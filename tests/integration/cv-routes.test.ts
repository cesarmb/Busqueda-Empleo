import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { createAuditRepo } from "../../src/storage/repositories/audit.js";
import { createConsentsRepo } from "../../src/storage/repositories/consents.js";
import { createCvsRepo } from "../../src/storage/repositories/cvs.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { MAX_CV_BYTES, registerCvRoutes } from "../../src/web/handlers/cv.js";
import { createRouter } from "../../src/web/router.js";
import { createSessionStore, SESSION_COOKIE } from "../../src/web/session.js";
import { CONSENT_TEXTS } from "../../src/web/views/consent-texts.js";
import { appRequest, cookieFrom } from "../helpers/app.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";
import { multipartBody } from "../helpers/multipart.js";

const PDF = new Uint8Array(Buffer.from("%PDF-1.7\nCV de prueba con experiencia en Java\n%%EOF"));

function setup() {
  const db = freshDb();
  const clock = new FakeClock("2026-11-27T18:00:00.000Z");
  const random = new FakeRandom();
  const ids = new SequentialIdGenerator();
  const users = createUsersRepo(db, clock, ids);
  const sessions = createSessionStore({ db, clock, random, users, secureCookies: false });
  const cvs = createCvsRepo(db, clock, createCipher(Buffer.alloc(32, 7), random));
  const consents = createConsentsRepo(db, clock, ids);
  const audit = createAuditRepo(db, clock, ids);
  const router = createRouter({
    resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
  });
  registerCvRoutes(router, { cvs, consents, audit });
  function login(email: string, role: "user" | "admin" = "user") {
    const user = users.create({ email, name: "Persona", role });
    const s = sessions.create(user.id);
    return { userId: user.id, cookie: cookieFrom(s.setCookie), csrf: s.csrfToken };
  }
  return { db, router, cvs, consents, audit, login };
}

function upload(
  who: { cookie: string; csrf: string },
  file: { filename: string; type: string; data: Uint8Array },
) {
  const boundary = "----limite";
  return appRequest("POST", "/cv", {
    cookie: who.cookie,
    form: { _csrf: who.csrf },
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    body: multipartBody(boundary, { _csrf: who.csrf }, { name: "cv", ...file }),
  });
}

describe("CV y consentimiento", () => {
  it("guarda un PDF cifrado y solo su dueño lo tiene", async () => {
    const { router, cvs, db, login } = setup();
    const ana = login("ana@b.mx");
    const beto = login("beto@b.mx");
    const res = await router.handle(upload(ana, { filename: "cv.pdf", type: "application/pdf", data: PDF }));
    assert.equal(res.status, 303);
    assert.equal(res.headers.location, "/search");
    assert.equal(cvs.info(ana.userId)?.fileName, "cv.pdf");
    assert.deepEqual(cvs.get(ana.userId)?.data, PDF);
    assert.equal(cvs.get(beto.userId), undefined);
    const stored = db.prepare("SELECT content FROM cvs WHERE user_id = ?").get(ana.userId)?.content;
    assert.ok(stored instanceof Uint8Array);
    assert.ok(!Buffer.from(stored).toString("latin1").includes("%PDF"), "el contenido está cifrado");
  });

  it("no hay ninguna ruta que devuelva el CV, ni para administradores", async () => {
    const { router, login } = setup();
    const ana = login("ana@b.mx");
    await router.handle(upload(ana, { filename: "cv.pdf", type: "application/pdf", data: PDF }));
    const admin = login("admin@b.mx", "admin");
    for (const path of ["/cv", `/cv/${ana.userId}`, "/cv/download"]) {
      const res = await router.handle(appRequest("GET", path, { cookie: admin.cookie }));
      assert.equal(res.status, 404, path);
    }
  });

  it("más de 5 MB responde 413 y un archivo que no es PDF 415", async () => {
    const { router, cvs, login } = setup();
    const ana = login("ana@b.mx");
    assert.equal(MAX_CV_BYTES, 5 * 1024 * 1024);
    const big = new Uint8Array(MAX_CV_BYTES + 1);
    big.set(PDF);
    const tooBig = await router.handle(
      upload(ana, { filename: "cv.pdf", type: "application/pdf", data: big }),
    );
    assert.equal(tooBig.status, 413);
    const notPdf = await router.handle(
      upload(ana, { filename: "cv.pdf", type: "application/pdf", data: Buffer.from("hola, no soy un pdf") }),
    );
    assert.equal(notPdf.status, 415);
    const noFile = await router.handle(
      appRequest("POST", "/cv", { cookie: ana.cookie, form: { _csrf: ana.csrf } }),
    );
    assert.equal(noFile.status, 415);
    assert.equal(cvs.info(ana.userId), undefined);
  });

  it("POST /cv/delete borra el CV", async () => {
    const { router, cvs, login } = setup();
    const ana = login("ana@b.mx");
    await router.handle(upload(ana, { filename: "cv.pdf", type: "application/pdf", data: PDF }));
    const res = await router.handle(
      appRequest("POST", "/cv/delete", { cookie: ana.cookie, form: { _csrf: ana.csrf } }),
    );
    assert.equal(res.status, 303);
    assert.equal(cvs.get(ana.userId), undefined);
  });

  it("otorga y retira el consentimiento por proveedor, con versión del texto y registro de auditoría", async () => {
    const { router, consents, audit, login } = setup();
    const ana = login("ana@b.mx");
    const grant = await router.handle(
      appRequest("POST", "/cv/consent", {
        cookie: ana.cookie,
        form: { _csrf: ana.csrf, provider: "anthropic" },
      }),
    );
    assert.equal(grant.status, 303);
    const active = consents.active(ana.userId, "anthropic");
    assert.equal(active?.textVersion, CONSENT_TEXTS.anthropic.version);
    assert.equal(active?.revokedAt, null);
    assert.equal(consents.active(ana.userId, "openai"), undefined, "es por proveedor");

    await router.handle(
      appRequest("POST", "/cv/consent/revoke", {
        cookie: ana.cookie,
        form: { _csrf: ana.csrf, provider: "anthropic" },
      }),
    );
    assert.equal(consents.active(ana.userId, "anthropic"), undefined);
    const [entry] = consents.history(ana.userId);
    assert.ok(entry?.grantedAt);
    assert.ok(entry?.revokedAt);

    const actions = audit.list().map((e) => [e.action, e.target, e.details]);
    assert.deepEqual(actions, [
      ["cv_consent_revoked", ana.userId, { provider: "anthropic" }],
      [
        "cv_consent_granted",
        ana.userId,
        { provider: "anthropic", textVersion: CONSENT_TEXTS.anthropic.version },
      ],
    ]);
    assert.ok(!JSON.stringify(audit.list()).includes("ana@b.mx"), "sin datos personales");
  });

  it("un proveedor no permitido responde 422", async () => {
    const { router, login } = setup();
    const ana = login("ana@b.mx");
    const res = await router.handle(
      appRequest("POST", "/cv/consent", {
        cookie: ana.cookie,
        form: { _csrf: ana.csrf, provider: "mistral" },
      }),
    );
    assert.equal(res.status, 422);
  });

  it("cada texto de consentimiento dice qué se envía, a quién, para qué y advierte de los planes gratuitos", () => {
    for (const provider of ["anthropic", "openai", "gemini"] as const) {
      const { text, version } = CONSENT_TEXTS[provider];
      assert.match(version, /^\d{4}-\d{2}-\d{2}/);
      assert.match(text, /CV/);
      assert.match(text, /vacantes/);
      assert.match(text, /ranking/i);
      assert.match(text, /retenci|guard/i);
    }
    assert.match(CONSENT_TEXTS.gemini.text, /gratuit/i);
  });

  it("004: el consentimiento de OpenRouter tiene su versión y explica cómo viaja el CV y la privacidad exigida", async () => {
    const { text, version } = CONSENT_TEXTS.openrouter;
    assert.equal(version, "2026-11-30.1");
    assert.match(text, /OpenRouter/);
    assert.match(text, /reenvía al proveedor del modelo que elegiste/);
    assert.match(text, /sin lectores intermedios/);
    assert.match(text, /no guardan tus datos/);
    assert.match(text, /no entrenan/);
    assert.match(text, /no se\s+envía nada/);

    const { router, consents, login } = setup();
    const ana = login("ana@b.mx");
    await router.handle(
      appRequest("POST", "/cv/consent", {
        cookie: ana.cookie,
        form: { _csrf: ana.csrf, provider: "openrouter" },
      }),
    );
    assert.equal(consents.active(ana.userId, "openrouter")?.textVersion, "2026-11-30.1");
  });
});

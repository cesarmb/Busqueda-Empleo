// 006, contracts/http-routes.md: la Fase 0 guarda el perfil pegado, lo califica con IA solo con la acción explícita
// (FR-006, SC-003) y muestra el marcador y las 12 tarjetas "arreglar primero".
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { nodeRandom } from "../../src/adapters/system.js";
import type { RankingError } from "../../src/domain/ranking-provider.js";
import type { ProfileInput } from "../../src/domain/studio/profile-input.js";
import {
  type AiCriterionScore,
  type ProfileProposal,
  validateProposals,
  validateScore,
} from "../../src/domain/studio/profile-review.js";
import { PROFILE_RUBRIC } from "../../src/domain/studio/profile-rubric.js";
import type {
  ProfileProposalRequest,
  ProfileScoreRequest,
  StudioOutcome,
} from "../../src/domain/studio/writer-port.js";
import { createStudioProfilesRepo } from "../../src/storage/repositories/studio-profiles.js";
import { fixtureJson, fixtureText } from "../helpers/fixture.js";
import { ADMIN_EMAIL, fullApp, TEST_CONFIG } from "../helpers/full-app.js";
import { fakeStudioWriter } from "../helpers/studio-writer.js";

type ScoreOutcome = StudioOutcome<{ readonly criteria: readonly AiCriterionScore[] }>;

const PROFILE = fixtureJson<ProfileInput>("studio-profile/profile-es.json");

const scoreOf = (file: string): ScoreOutcome => {
  const v = validateScore(fixtureText(`studio-profile/${file}.json`));
  if (!v.ok) throw new Error(v.reason);
  return { ok: true, value: { criteria: v.value } };
};

/** El formulario de la Fase 0 con los nombres de campo del contrato. */
function profileForm(p: ProfileInput): Record<string, string> {
  const form: Record<string, string> = {
    target: p.target,
    headline: p.headline,
    about: p.about,
    current_role: p.currentRole,
    featured: p.featured,
    skills: p.skills,
    url: p.url,
    recommendations: p.recommendations,
  };
  p.experiences.forEach((e, i) => {
    form[`experience_${i + 1}`] = e;
  });
  if (p.photo.face) form.photo_face = "on";
  if (p.photo.recent) form.photo_recent = "on";
  if (p.photo.background) form.photo_background = "on";
  if (p.banner.message) form.banner_message = "on";
  if (p.banner.custom) form.banner_custom = "on";
  return form;
}

type ProposeOutcome = StudioOutcome<{ readonly proposals: readonly ProfileProposal[] }>;

async function setup(options: { connect?: boolean; consent?: boolean; timeoutMs?: number } = {}) {
  const calls: ProfileScoreRequest[] = [];
  const proposeCalls: ProfileProposalRequest[] = [];
  let next: (() => Promise<ScoreOutcome>)[] = [];
  let proposalsFile = "proposals-valid";
  const writer = fakeStudioWriter({
    scoreProfile: async (_c, request) => {
      calls.push(request);
      const answer = next.shift();
      return answer === undefined ? scoreOf("score-valid") : answer();
    },
    proposeProfile: async (_c, request): Promise<ProposeOutcome> => {
      proposeCalls.push(request);
      const v = validateProposals(fixtureText(`studio-profile/${proposalsFile}.json`), request.sections);
      return v.ok ? { ok: true, value: { proposals: v.value } } : { ok: false, error: "invalid_output" };
    },
  });
  const w = fullApp({
    aiProviders: new Map([["gemini", writer]]),
    ...(options.timeoutMs === undefined ? {} : { profileAiTimeoutMs: options.timeoutMs }),
  });
  const admin = await w.login(ADMIN_EMAIL);
  if (options.connect !== false) await admin.post("/connect/ai/gemini", { key: "AIza-prueba-1234" });
  if (options.connect !== false && options.consent !== false) await admin.post("/linkedin/consent", {});
  const adminId = String(w.db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN_EMAIL)?.id);
  const repo = createStudioProfilesRepo(
    w.db,
    w.clock,
    createCipher(TEST_CONFIG.dataEncryptionKey, nodeRandom),
  );
  return {
    w,
    admin,
    adminId,
    repo,
    calls,
    proposeCalls,
    proposeWith: (file: string) => {
      proposalsFile = file;
    },
    answerWith: (...answers: (() => Promise<ScoreOutcome>)[]) => {
      next = answers;
    },
    failWith: (error: RankingError) => {
      next = [async () => ({ ok: false, error })];
    },
  };
}

const score = (admin: Awaited<ReturnType<typeof setup>>["admin"], form: Record<string, string> = {}) =>
  admin.post("/linkedin/profile/score", { confirm: "yes", ...form });

describe("Fase 0: formulario y guardar", () => {
  it("muestra el formulario vacío con todos los campos y el aviso de pegar a mano, sin llamar a la IA", async () => {
    const { admin, calls } = await setup();
    const res = await admin.get("/linkedin?phase=profile&week=2026-01-05");
    assert.equal(res.status, 200);
    const body = String(res.body);
    for (const name of [
      "target",
      "headline",
      "about",
      "current_role",
      "experience_1",
      "experience_2",
      "experience_3",
      "featured",
      "skills",
      "url",
      "recommendations",
      "photo_face",
      "photo_recent",
      "photo_background",
      "banner_message",
      "banner_custom",
    ]) {
      assert.match(body, new RegExp(`name="${name}"`), name);
    }
    assert.match(body, /El portal nunca cambia tu perfil de LinkedIn/);
    assert.match(body, /Calificar con IA/);
    assert.match(body, /data-disable-on-submit/);
    assert.equal(calls.length, 0);
  });

  it("guarda el perfil y responde 303 sin llamar a la IA", async () => {
    const { admin, adminId, repo, calls } = await setup();
    const res = await admin.post("/linkedin/profile", profileForm(PROFILE));
    assert.equal(res.status, 303);
    assert.equal(res.headers.location, "/linkedin?phase=profile");
    assert.deepEqual(repo.getProfile(adminId), PROFILE);
    const page = String((await admin.get("/linkedin?phase=profile")).body);
    assert.ok(page.includes(PROFILE.currentRole));
    assert.equal(calls.length, 0);
  });

  it("un campo demasiado largo responde 422, conserva lo escrito y no guarda", async () => {
    const { admin, adminId, repo } = await setup();
    const res = await admin.post("/linkedin/profile", { ...profileForm(PROFILE), about: "a".repeat(3001) });
    assert.equal(res.status, 422);
    assert.match(String(res.body), /acerca de no puede pasar de 3,000/);
    assert.ok(String(res.body).includes(PROFILE.currentRole), "conserva lo escrito");
    assert.equal(repo.getProfile(adminId), undefined);
  });
});

describe("Fase 0: calificar con IA", () => {
  it("sin confirm=yes responde 422 y no llama", async () => {
    const { admin, calls } = await setup();
    await admin.post("/linkedin/profile", profileForm(PROFILE));
    const res = await admin.post("/linkedin/profile/score", {});
    assert.equal(res.status, 422);
    assert.equal(calls.length, 0);
  });

  it("sin el puesto o tema responde 422 y no llama", async () => {
    const { admin, calls } = await setup();
    const res = await score(admin, { ...profileForm(PROFILE), target: "" });
    assert.equal(res.status, 422);
    assert.match(String(res.body), /Escribe el puesto o tema que buscas/);
    assert.equal(calls.length, 0);
  });

  it("sin IA conectada responde 409 con el enlace a Conectar; la página permite guardar", async () => {
    const { admin, calls } = await setup({ connect: false });
    const page = String((await admin.get("/linkedin?phase=profile")).body);
    assert.match(page, /href="\/connect"/);
    assert.equal((await admin.post("/linkedin/profile", profileForm(PROFILE))).status, 303);
    const res = await score(admin);
    assert.equal(res.status, 409);
    assert.match(String(res.body), /Conectar/);
    assert.equal(calls.length, 0);
  });

  it("sin el consentimiento vigente responde 409 con el consentimiento y no llama", async () => {
    const { admin, calls } = await setup({ consent: false });
    const page = String((await admin.get("/linkedin?phase=profile")).body);
    assert.match(page, /Aceptar y usar/);
    const res = await score(admin, profileForm(PROFILE));
    assert.equal(res.status, 409);
    assert.match(String(res.body), /consentimiento/i);
    assert.equal(calls.length, 0);
  });

  it("solo casillas y URL: califica por reglas sin llamar a la IA", async () => {
    const { admin, adminId, repo, calls } = await setup({ connect: false });
    const res = await score(admin, {
      target: "Java Senior",
      url: "https://www.linkedin.com/in/cesar-martinez-baeza",
      photo_face: "on",
      photo_recent: "on",
      photo_background: "on",
    });
    assert.equal(res.status, 303);
    assert.equal(calls.length, 0);
    assert.equal(repo.getReview(adminId)?.total, 10);
  });

  it("guarda la reseña y muestra el total y 12 tarjetas en orden arreglar primero", async () => {
    const { admin, adminId, repo, calls } = await setup();
    const res = await score(admin, profileForm(PROFILE));
    assert.equal(res.status, 303);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.target, PROFILE.target);
    const review = repo.getReview(adminId);
    assert.equal(review?.total, 48);
    assert.equal(review?.provider, "gemini");
    const body = String((await admin.get("/linkedin?phase=profile")).body);
    assert.match(body, /<strong[^>]*>48<\/strong>\s*\/100/);
    const cards = [...body.matchAll(/<li class="criterion" data-criterion="([a-z_]+)"/g)].map((m) => m[1]);
    assert.equal(cards.length, 12);
    // Pierden: titular 9, apertura 7, cuerpo 6, experiencia 5, URL 4, puesto 4, destacados 4, ...
    assert.deepEqual(cards.slice(0, 4), ["headline", "about_open", "about_body", "experience"]);
    const headline = PROFILE_RUBRIC[0];
    assert.match(body, /5 de 14/);
    assert.ok(body.includes(headline?.name ?? "?"));
    assert.match(body, /Falta un dato concreto en headline\./);
    assert.match(body, /Es lo que un reclutador lee primero de headline\./);
  });

  it("si la IA falla o responde algo inválido, muestra el mensaje y no guarda nada", async () => {
    const { admin, adminId, repo, failWith } = await setup();
    failWith("invalid_output");
    const res = await score(admin, profileForm(PROFILE));
    assert.equal(res.status, 503);
    assert.match(String(res.body), /inválid/);
    assert.equal(repo.getReview(adminId), undefined);
    assert.deepEqual(repo.getProfile(adminId), PROFILE, "el perfil sí queda guardado");
  });

  for (const error of ["invalid_key", "no_credit"] as const) {
    it(`con ${error} pide revisar Conectar y no guarda`, async () => {
      const { admin, adminId, repo, failWith } = await setup();
      failWith(error);
      const res = await score(admin, profileForm(PROFILE));
      assert.equal(res.status, 503);
      assert.match(String(res.body), /Revisa tu conexión en Conectar/);
      assert.equal(repo.getReview(adminId), undefined);
    });
  }

  it("si la IA no responde dentro del tope, avisa que tardó y un segundo intento funciona", async () => {
    const { admin, adminId, repo, answerWith } = await setup({ timeoutMs: 20 });
    answerWith(() => new Promise<ScoreOutcome>(() => {}));
    const res = await score(admin, profileForm(PROFILE));
    assert.equal(res.status, 503);
    assert.match(String(res.body), /tardó demasiado|no respondió a tiempo/);
    assert.equal(repo.getReview(adminId), undefined);
    assert.equal((await score(admin)).status, 303);
    assert.equal(repo.getReview(adminId)?.total, 48);
  });

  it("dos pedidos a la vez: el segundo responde 409 y hay una sola llamada; luego se puede volver a pedir", async () => {
    const { admin, calls, answerWith } = await setup();
    await admin.post("/linkedin/profile", profileForm(PROFILE));
    let release: () => void = () => {};
    answerWith(
      () =>
        new Promise<ScoreOutcome>((resolve) => {
          release = () => resolve(scoreOf("score-valid"));
        }),
    );
    const first = score(admin);
    await new Promise((r) => setImmediate(r));
    const second = await score(admin);
    assert.equal(second.status, 409);
    assert.match(String(second.body), /Ya se está calificando/);
    release();
    assert.equal((await first).status, 303);
    assert.equal(calls.length, 1);
    assert.equal((await score(admin)).status, 303);
    assert.equal(calls.length, 2);
  });

  it("calificar dos veces muestra el total anterior y el avance", async () => {
    const { admin, answerWith } = await setup();
    await score(admin, profileForm(PROFILE));
    answerWith(async () => scoreOf("score-full"));
    await score(admin);
    const body = String((await admin.get("/linkedin?phase=profile")).body);
    assert.match(body, /antes 48, ahora 91/);
  });

  it("después de calificar, cambiar el titular y guardar la marca desactualizada", async () => {
    const { admin } = await setup();
    await score(admin, profileForm(PROFILE));
    assert.doesNotMatch(String((await admin.get("/linkedin?phase=profile")).body), /desactualizada/);
    await admin.post("/linkedin/profile", { ...profileForm(PROFILE), headline: "Otro titular" });
    assert.match(
      String((await admin.get("/linkedin?phase=profile")).body),
      /Tu calificación está desactualizada/,
    );
  });

  it("con el consentimiento retirado la reseña sigue visible y calificar no llama", async () => {
    const { admin, calls } = await setup();
    await score(admin, profileForm(PROFILE));
    await admin.post("/linkedin/consent/revoke", {});
    const body = String((await admin.get("/linkedin?phase=profile")).body);
    assert.match(body, /<strong[^>]*>48<\/strong>/);
    assert.equal((await score(admin)).status, 409);
    assert.equal(calls.length, 1);
  });
});

const propose = (admin: Awaited<ReturnType<typeof setup>>["admin"]) =>
  admin.post("/linkedin/profile/propose", { confirm: "yes" });

/** La calificación de score-valid con las aptitudes completas: esa sección no lleva propuesta. */
const skillsComplete = async (): Promise<ScoreOutcome> => {
  const base = scoreOf("score-valid");
  if (!base.ok) return base;
  return {
    ok: true,
    value: {
      criteria: base.value.criteria.map((c) => (c.id === "skills" ? { ...c, points: 8, missing: "" } : c)),
    },
  };
};

describe("Fase 0: proponer cambios", () => {
  it("sin confirm=yes responde 422 y no llama", async () => {
    const { admin, proposeCalls } = await setup();
    await score(admin, profileForm(PROFILE));
    assert.equal((await admin.post("/linkedin/profile/propose", {})).status, 422);
    assert.equal(proposeCalls.length, 0);
  });

  it("sin reseña o con la reseña desactualizada responde 409 y no llama", async () => {
    const { admin, proposeCalls } = await setup();
    await admin.post("/linkedin/profile", profileForm(PROFILE));
    const none = await propose(admin);
    assert.equal(none.status, 409);
    assert.match(String(none.body), /Vuelve a calificar primero/);
    await score(admin);
    await admin.post("/linkedin/profile", { ...profileForm(PROFILE), headline: "Otro titular" });
    const stale = await propose(admin);
    assert.equal(stale.status, 409);
    assert.match(String(stale.body), /Vuelve a calificar primero/);
    assert.equal(proposeCalls.length, 0);
  });

  it("con todo completo responde 303 con 'Nada que proponer' y no llama", async () => {
    const { admin, proposeCalls, answerWith } = await setup();
    answerWith(async () => scoreOf("score-full"));
    await score(admin, profileForm(PROFILE));
    const res = await propose(admin);
    assert.equal(res.status, 303);
    assert.match(String((await admin.get(String(res.headers.location))).body), /Nada que proponer/);
    assert.equal(proposeCalls.length, 0);
  });

  it("una sola llamada; comparativas con texto actual, propuesta, Copiar bloque y humanizador", async () => {
    const { admin, proposeCalls, answerWith } = await setup();
    answerWith(skillsComplete);
    await score(admin, profileForm(PROFILE));
    assert.equal((await propose(admin)).status, 303);
    assert.equal(proposeCalls.length, 1);
    assert.ok(
      !proposeCalls[0]?.sections.some((x) => x.section === "skills"),
      "aptitudes completas: no se pide",
    );
    const body = String((await admin.get("/linkedin?phase=profile")).body);
    const compares = [...body.matchAll(/<section class="compare" data-section="([a-z_0-9]+)"/g)].map(
      (m) => m[1],
    );
    assert.deepEqual(compares, ["headline", "about", "experience_1"]);
    assert.match(body, /Texto actual/);
    assert.match(body, /Propuesta optimizada/);
    assert.match(body, /data-copy-target="proposal-headline"/);
    assert.match(body, /Copiar bloque/);
    assert.match(body, /Humanizador: \d+\/100/);
    assert.match(body, /src="\/static\/js\/client\/copy-block\.js"/);
    assert.match(body, /pegas a mano/);
    assert.ok(body.includes("Backend Java Senior | Pagos y microservicios"));
  });

  it("una propuesta con error muestra su mensaje y las demás siguen", async () => {
    const { admin, proposeWith } = await setup();
    proposeWith("proposals-over-limit");
    await score(admin, profileForm(PROFILE));
    await propose(admin);
    const body = String((await admin.get("/linkedin?phase=profile")).body);
    assert.match(body, /La IA se pasó del límite; vuelve a proponer/);
    assert.match(body, /<section class="compare" data-section="about"/);
  });

  it("sin voz guardada avisa del tono neutro y enlaza a la Fase 1; con voz la manda", async () => {
    const { admin, proposeCalls } = await setup();
    await score(admin, profileForm(PROFILE));
    await propose(admin);
    const body = String((await admin.get("/linkedin?phase=profile")).body);
    assert.match(body, /tono neutro/);
    assert.match(body, /href="\/linkedin\?phase=strategy"/);
    assert.equal(proposeCalls[0]?.voice, null);
    await admin.post("/linkedin/voice", { whoIAm: "Backend de pagos", tone: "Directo" });
    await propose(admin);
    assert.equal(proposeCalls[1]?.voice?.whoIAm, "Backend de pagos");
    assert.doesNotMatch(String((await admin.get("/linkedin?phase=profile")).body), /tono neutro/);
  });

  it("calificar de nuevo borra las propuestas anteriores", async () => {
    const { admin } = await setup();
    await score(admin, profileForm(PROFILE));
    await propose(admin);
    assert.match(String((await admin.get("/linkedin?phase=profile")).body), /class="compare"/);
    await score(admin);
    assert.doesNotMatch(String((await admin.get("/linkedin?phase=profile")).body), /class="compare"/);
  });
});

describe("Fase 0: borrar el perfil pegado", () => {
  it("sin confirm=yes pide confirmar y no borra", async () => {
    const { admin, adminId, repo } = await setup();
    await score(admin, profileForm(PROFILE));
    const res = await admin.post("/linkedin/profile/delete", {});
    assert.equal(res.status, 200);
    assert.match(String(res.body), /Borrar mi perfil pegado/);
    assert.match(String(res.body), /name="confirm" value="yes"/);
    assert.ok(repo.getProfile(adminId) !== undefined);
  });

  it("con confirm=yes borra perfil y reseña, sin llamar a la IA, y deja los datos de otra persona", async () => {
    const { w, admin, adminId, repo, calls, proposeCalls } = await setup();
    await score(admin, profileForm(PROFILE));
    await admin.post("/admin/users", { email: "ana@b.mx", name: "Ana", role: "user" });
    const anaId = String(w.db.prepare("SELECT id FROM users WHERE email = 'ana@b.mx'").get()?.id);
    repo.saveProfile(anaId, PROFILE);
    const before = calls.length;
    const res = await admin.post("/linkedin/profile/delete", { confirm: "yes" });
    assert.equal(res.status, 303);
    assert.equal(repo.getProfile(adminId), undefined);
    assert.equal(repo.getReview(adminId), undefined);
    assert.deepEqual(repo.getProfile(anaId), PROFILE);
    assert.equal(calls.length, before);
    assert.equal(proposeCalls.length, 0);
    const page = String((await admin.get("/linkedin?phase=profile")).body);
    assert.ok(!page.includes(PROFILE.currentRole));
    assert.match(page, /sin calificar/);
  });
});

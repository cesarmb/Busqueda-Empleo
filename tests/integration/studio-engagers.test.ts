// 003, historia 4 (FR-021 a FR-025): quién reaccionó y comentó un post propio. Traerlo cuesta (Apify) y la IA solo
// clasifica a quienes las reglas no pudieron, ambas con confirm=yes. Los datos de terceros van cifrados.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RankingProvider } from "../../src/domain/ranking-provider.js";
import type { ClassifyRequest, StudioWriter } from "../../src/domain/studio/writer-port.js";
import { apifyRuns } from "../helpers/apify-actor.js";
import { FakeHttpClient, response } from "../helpers/fakes.js";
import { fixtureText } from "../helpers/fixture.js";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";

const PUBLORA = "https://api.publora.com/api/v1";
const APIFY = "https://api.apify.com/v2";
const ACTOR = "scraping_solutions~linkedin-posts-engagers-likers-and-commenters-no-cookies";
const POST_URN = "urn:li:share:7300000000000000001";
const TEXT = "Hace 30 días dejé de aplicar a ciegas. Armé un portal que compara 215 vacantes con mi CV.";

const LIKERS = [
  {
    name: "Marta Ejemplo",
    headline: "Technical Recruiter at Nimbus Labs",
    profile_url: "https://www.linkedin.com/in/marta",
  },
  { name: "Pedro Ejemplo", headline: "CTO en Fintech Sur", profile_url: "https://www.linkedin.com/in/pedro" },
  {
    name: "Ana Consultora",
    headline: "Consultora independiente",
    profile_url: "https://www.linkedin.com/in/ana-c",
  },
  { name: "Rosa Ejemplo", headline: "Reclutadora TI", profile_url: "https://www.linkedin.com/in/rosa" },
  {
    name: "Iván Ejemplo",
    headline: "Headhunter de tecnología",
    profile_url: "https://www.linkedin.com/in/ivan",
  },
];
const COMMENTERS = [
  {
    name: "Marta Ejemplo",
    headline: "Technical Recruiter at Nimbus Labs",
    profile_url: "https://www.linkedin.com/in/marta",
  },
  { name: "Luis Ejemplo", headline: "Backend Developer", profile_url: "https://www.linkedin.com/in/luis" },
];

function http() {
  const h = new FakeHttpClient()
    .on(`${PUBLORA}/platform-connections`, response(200, fixtureText("publora/platform-connections.json")))
    .on(`${APIFY}/users/me`, response(200, JSON.stringify({ data: { id: "u1" } })))
    .on(`${APIFY}/acts/${ACTOR}/runs?waitForFinish=15`, (req) => {
      const type = JSON.parse(req.body ?? "{}").type === "commenters" ? "commenters" : "likers";
      return response(
        201,
        JSON.stringify({ data: { id: `run-${type}`, status: "SUCCEEDED", defaultDatasetId: `ds-${type}` } }),
      );
    })
    .on(
      `${APIFY}/datasets/ds-likers/items?clean=true&format=json&offset=0&limit=100`,
      response(200, JSON.stringify(LIKERS)),
    )
    .on(
      `${APIFY}/datasets/ds-commenters/items?clean=true&format=json&offset=0&limit=100`,
      response(200, JSON.stringify(COMMENTERS)),
    );
  return h;
}

async function setup(options: { consent?: boolean } = {}) {
  const classify: ClassifyRequest[] = [];
  const gemini: RankingProvider & StudioWriter = {
    id: "gemini",
    validateKey: async () => true,
    rank: async () => ({ ok: false, error: "unavailable" }),
    draftPost: async () => ({ ok: false, error: "unavailable" }),
    nextQuestion: async () => ({ ok: false, error: "unavailable" }),
    draftComments: async () => ({ ok: false, error: "unavailable" }),
    draftReply: async () => ({ ok: false, error: "unavailable" }),
    scoreProfile: async () => ({ ok: false, error: "unavailable" }),
    proposeProfile: async () => ({ ok: false, error: "unavailable" }),
    classifyPeople: async (_key, request) => {
      classify.push(request);
      return {
        ok: true,
        value: {
          people: request.people.map((p) => ({
            id: p.id,
            class: "buyer",
            reason: "Consultora: puede contratar",
          })),
        },
      };
    },
  };
  const h = http();
  const w = fullApp({ http: h, aiProviders: new Map([["gemini", gemini]]) });
  const admin = await w.login(ADMIN_EMAIL);
  await admin.post("/connect/ai/gemini", { key: "AIza-prueba-1234" });
  if (options.consent !== false) await admin.post("/linkedin/consent", {});
  await admin.post("/connect/apify", { token: "apify_api_prueba" });
  const created = await admin.post("/linkedin/drafts", { destination: "quality", text: TEXT });
  const draftId = new URL(String(created.headers.location), "http://x").searchParams.get("draft") ?? "";
  await admin.post(`/linkedin/drafts/${draftId}/approve-exception`, {
    text: TEXT,
    reason: "Lo reviso yo, va así.",
  });
  const now = w.clock.now().toISOString();
  w.db
    .prepare(
      `INSERT INTO studio_schedules (id, user_id, draft_id, post_group_id, scheduled_at, status, idempotency_key, posted_urn, permalink, published_at, created_at, updated_at)
       SELECT 'sch1', user_id, id, 'pg_001', ?, 'published', 'k', ?, ?, ?, ?, ? FROM studio_drafts WHERE id = ?`,
    )
    .run(now, POST_URN, `https://www.linkedin.com/feed/update/${POST_URN}/`, now, now, now, draftId);
  w.db.prepare("UPDATE studio_drafts SET status = 'published' WHERE id = ?").run(draftId);
  h.requests.length = 0;
  const engagers = () =>
    w.db
      .prepare("SELECT id, kind, class, class_reason, class_source FROM studio_engagers ORDER BY rowid")
      .all()
      .map((r) => ({
        id: String(r.id),
        kind: r.kind,
        class: r.class,
        reason: r.class_reason,
        source: r.class_source,
      }));
  const page = async () => String((await admin.get("/linkedin?phase=metrics&week=2026-11-23")).body);
  const fetchAll = () => admin.post(`/linkedin/drafts/${draftId}/engagers`, { confirm: "yes" });
  return { w, h, admin, draftId, classify, engagers, page, fetchAll };
}

describe("quién interactuó", () => {
  it("sin confirm=yes no se consulta Apify (constitución 1.1.0)", async () => {
    const { admin, h, draftId, engagers } = await setup();
    assert.equal((await admin.post(`/linkedin/drafts/${draftId}/engagers`, {})).status, 422);
    assert.equal(apifyRuns(h).length, 0);
    assert.deepEqual(engagers(), []);
  });

  it("al traerlos se juntan los que reaccionaron y comentaron, y se clasifican con reglas y su motivo", async () => {
    const { h, engagers, page, fetchAll } = await setup();
    assert.equal((await fetchAll()).status, 303);
    assert.equal(apifyRuns(h).length, 2, "una corrida por tipo");
    const list = engagers();
    assert.equal(list.length, 6);
    assert.deepEqual(
      list.map((e) => [e.kind, e.class, e.source]),
      [
        ["both", "recruiter", "rules"],
        ["liker", "buyer", "rules"],
        ["liker", "unknown", "rules"],
        ["liker", "recruiter", "rules"],
        ["liker", "recruiter", "rules"],
        ["commenter", "peer", "rules"],
      ],
    );
    const body = await page();
    assert.ok(body.includes("Marta Ejemplo"));
    assert.match(body, /titular contiene &quot;recruiter&quot;/);
    assert.match(body, /Seguimiento sugerido/);
    assert.match(body, /Escríbele/);
  });

  it("los nombres, titulares y perfiles se guardan cifrados", async () => {
    const { w, fetchAll } = await setup();
    await fetchAll();
    const raw = JSON.stringify(
      w.db
        .prepare("SELECT content FROM studio_engagers")
        .all()
        .map((r) => Buffer.from(r.content as Uint8Array).toString("latin1")),
    );
    assert.ok(!raw.includes("Marta") && !raw.includes("linkedin.com/in"));
  });

  it("corregir la clase la deja con fuente user", async () => {
    const { admin, engagers, fetchAll } = await setup();
    await fetchAll();
    const luis = engagers().find((e) => e.class === "peer");
    assert.equal((await admin.post(`/linkedin/engagers/${luis?.id}/class`, { class: "jefe" })).status, 422);
    assert.equal((await admin.post(`/linkedin/engagers/${luis?.id}/class`, { class: "buyer" })).status, 303);
    assert.deepEqual(
      engagers().find((e) => e.id === luis?.id),
      { id: luis?.id, kind: "commenter", class: "buyer", reason: "corregido a mano", source: "user" },
    );
  });

  it("la IA clasifica solo a los que quedaron sin clasificar, con confirm=yes y consentimiento vigente (FR-023)", async () => {
    const { admin, draftId, classify, engagers, fetchAll } = await setup();
    await fetchAll();
    assert.equal((await admin.post(`/linkedin/drafts/${draftId}/engagers/classify`, {})).status, 422);
    assert.equal(classify.length, 0);
    assert.equal(
      (await admin.post(`/linkedin/drafts/${draftId}/engagers/classify`, { confirm: "yes" })).status,
      303,
    );
    assert.equal(classify.length, 1);
    assert.deepEqual(
      classify[0]?.people.map((p) => p.headline),
      ["Consultora independiente"],
    );
    assert.ok(!JSON.stringify(classify[0]).includes("linkedin.com"), "no manda perfiles");
    const ana = engagers()[2];
    assert.deepEqual([ana?.class, ana?.source], ["buyer", "ai"]);
  });

  it("sin el consentimiento vigente la IA no clasifica", async () => {
    const { admin, draftId, classify, fetchAll } = await setup({ consent: false });
    await fetchAll();
    assert.equal(
      (await admin.post(`/linkedin/drafts/${draftId}/engagers/classify`, { confirm: "yes" })).status,
      409,
    );
    assert.equal(classify.length, 0);
  });

  it("agregar a las cuentas del plan de la semana siguiente respeta los límites de cada grupo (FR-025)", async () => {
    const { w, admin, engagers, fetchAll } = await setup();
    await fetchAll();
    const list = engagers();
    const recruiters = list.filter((e) => e.class === "recruiter");
    const unknown = list.find((e) => e.class === "unknown");
    assert.equal(
      (await admin.post(`/linkedin/engagers/${unknown?.id}/to-plan`, {})).status,
      422,
      "primero clasifícala",
    );
    // Los reclutadores van al grupo de posibles clientes o reclutadores, que admite 2.
    assert.equal((await admin.post(`/linkedin/engagers/${recruiters[0]?.id}/to-plan`, {})).status, 303);
    assert.equal(
      (await admin.post(`/linkedin/engagers/${recruiters[0]?.id}/to-plan`, {})).status,
      422,
      "ya está",
    );
    assert.equal((await admin.post(`/linkedin/engagers/${recruiters[1]?.id}/to-plan`, {})).status, 303);
    const full = await admin.post(`/linkedin/engagers/${recruiters[2]?.id}/to-plan`, {});
    assert.equal(full.status, 422);
    assert.match(String(full.body), /2/);
    const plan = await (await w.login(ADMIN_EMAIL)).get("/linkedin?phase=strategy&week=2026-11-30");
    assert.ok(String(plan.body).includes("Marta Ejemplo"));
  });
});

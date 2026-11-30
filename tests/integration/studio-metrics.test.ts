// 003, historia 3 (FR-017 a FR-020): métricas de los posts publicados. Primero la lectura sin costo de Publora; el
// respaldo con Apify cuesta y solo corre con confirm=yes.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { apifyActor, apifyRuns } from "../helpers/apify-actor.js";
import { FakeHttpClient, response } from "../helpers/fakes.js";
import { fixtureJson, fixtureText } from "../helpers/fixture.js";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";

const PUBLORA = "https://api.publora.com/api/v1";
const STATS = `${PUBLORA}/linkedin-post-statistics`;
const POST_URN = "urn:li:share:7300000000000000001";
const TEXT = "Hace 30 días dejé de aplicar a ciegas. Armé un portal que compara 215 vacantes con mi CV.";
const ok = (file: string, status = 200) => response(status, fixtureText(`publora/${file}`));
const DAY = 86_400_000;

async function setup(options: { urn?: string | null } = {}) {
  const http = new FakeHttpClient()
    .on(`${PUBLORA}/platform-connections`, ok("platform-connections.json"))
    .on(STATS, ok("linkedin-post-statistics.json"))
    .on("https://api.apify.com/v2/users/me", response(200, JSON.stringify({ data: { id: "u1" } })));
  apifyActor(http, "apimaestro/linkedin-post-detail", fixtureJson("apify-linkedin/post-detail.json"));
  const w = fullApp({ http });
  const admin = await w.login(ADMIN_EMAIL);
  await admin.post("/connect/publora", { key: "sk_publora_prueba" });
  await admin.post("/connect/publora/account", { platformId: "linkedin-Ab12Cd34" });
  await admin.post("/connect/apify", { token: "apify_api_prueba" });
  const created = await admin.post("/linkedin/drafts", { destination: "quality", text: TEXT });
  const draftId = new URL(String(created.headers.location), "http://x").searchParams.get("draft") ?? "";
  await admin.post(`/linkedin/drafts/${draftId}/approve-exception`, {
    text: TEXT,
    reason: "Lo reviso yo, va así.",
  });
  const urn = options.urn === undefined ? POST_URN : options.urn;
  if (urn !== null) {
    const now = w.clock.now().toISOString();
    w.db
      .prepare(
        `INSERT INTO studio_schedules (id, user_id, draft_id, post_group_id, scheduled_at, status, idempotency_key, posted_urn, permalink, published_at, created_at, updated_at)
         SELECT 'sch1', user_id, id, 'pg_001', ?, 'published', 'k', ?, ?, ?, ?, ? FROM studio_drafts WHERE id = ?`,
      )
      .run(now, urn, `https://www.linkedin.com/feed/update/${urn}/`, now, now, now, draftId);
  }
  w.db.prepare("UPDATE studio_drafts SET status = 'published' WHERE id = ?").run(draftId);
  http.requests.length = 0;
  const readings = () =>
    w.db
      .prepare("SELECT source, impressions, reactions FROM studio_metrics ORDER BY read_at, rowid")
      .all()
      .map((r) => [r.source, r.impressions, r.reactions]);
  const statusOf = () => w.db.prepare("SELECT status FROM studio_drafts WHERE id = ?").get(draftId)?.status;
  const page = async () => String((await admin.get("/linkedin?phase=metrics&week=2026-11-23")).body);
  return { w, http, admin, draftId, readings, statusOf, page };
}

describe("Métricas", () => {
  it("antes de medir, la fase muestra el post publicado y la barra lo cuenta por medir", async () => {
    const { page } = await setup();
    const body = await page();
    assert.ok(body.includes("Hace 30 días dejé de aplicar"));
    assert.match(body, /1 por medir/);
    assert.match(body, /Actualizar métricas/);
  });

  it("la lectura sin costo de Publora guarda fecha y fuente y pasa la tarjeta a Medido (FR-017)", async () => {
    const { admin, http, draftId, readings, statusOf, page } = await setup();
    const res = await admin.post(`/linkedin/drafts/${draftId}/metrics`, {});
    assert.equal(res.status, 303);
    assert.deepEqual(JSON.parse(http.requests.find((r) => r.url === STATS)?.body ?? "{}"), {
      postedId: POST_URN,
      platformId: "linkedin-Ab12Cd34",
      queryTypes: "ALL",
    });
    assert.deepEqual(readings(), [["publora", 1240, 41]]);
    assert.equal(statusOf(), "measured");
    const body = await page();
    assert.ok(body.includes("1,240"));
    assert.match(body, /1 medido · 1,240 impresiones/);
    assert.equal(apifyRuns(http).length, 0, "Publora no cuesta: no se usó Apify");
  });

  it("una segunda lectura conserva la anterior y se muestra la más reciente", async () => {
    const { w, http, admin, draftId, readings } = await setup();
    await admin.post(`/linkedin/drafts/${draftId}/metrics`, {});
    w.clock.advance(DAY);
    http.on(
      STATS,
      response(
        200,
        JSON.stringify({
          success: true,
          metrics: { IMPRESSION: 2000, REACTION: 50, COMMENT: 10, RESHARE: 4 },
        }),
      ),
    );
    const again = await w.login(ADMIN_EMAIL);
    await again.post(`/linkedin/drafts/${draftId}/metrics`, {});
    assert.deepEqual(readings(), [
      ["publora", 1240, 41],
      ["publora", 2000, 50],
    ]);
    assert.ok(String((await again.get("/linkedin?phase=metrics&week=2026-11-23")).body).includes("2,000"));
  });

  it("el respaldo con Apify solo corre con confirm=yes y guarda su fuente (FR-018)", async () => {
    const { admin, http, draftId, readings, statusOf } = await setup();
    assert.equal((await admin.post(`/linkedin/drafts/${draftId}/metrics/apify`, {})).status, 422);
    assert.equal(apifyRuns(http).length, 0);
    assert.equal(
      (await admin.post(`/linkedin/drafts/${draftId}/metrics/apify`, { confirm: "yes" })).status,
      303,
    );
    assert.equal(apifyRuns(http).length, 1);
    assert.deepEqual(readings(), [["apify", null, 120]]);
    assert.equal(statusOf(), "measured");
  });

  it("si el plan de Publora no da estadísticas, se ofrece Apify y la llave sigue vigente", async () => {
    const { w, http, admin, draftId } = await setup();
    http.on(STATS, response(403, '{"error":"API access is not enabled for this account"}'));
    const res = await admin.post(`/linkedin/drafts/${draftId}/metrics`, {});
    assert.equal(res.status, 422);
    assert.match(String(res.body), /Apify/);
    assert.equal(
      w.db.prepare("SELECT status FROM connections WHERE tool = 'publora'").get()?.status,
      "connected",
    );
  });

  it("un post borrado en LinkedIn queda marcado sin borrar la tarjeta", async () => {
    const { http, admin, draftId, statusOf, page } = await setup();
    http.on(STATS, response(404, '{"error":"Post not found"}'));
    await admin.post(`/linkedin/drafts/${draftId}/metrics`, {});
    assert.equal(statusOf(), "published", "la tarjeta sigue");
    assert.match(await page(), /ya no está en LinkedIn/);
  });

  it("un post publicado a mano no tiene enlace para medirlo", async () => {
    const { http, admin, draftId } = await setup({ urn: null });
    const res = await admin.post(`/linkedin/drafts/${draftId}/metrics`, {});
    assert.equal(res.status, 422);
    assert.match(String(res.body), /Publora/);
    assert.equal(http.requests.length, 0);
  });

  it("compara por fórmula de gancho y por tipo de contenido (FR-019)", async () => {
    const { admin, draftId, page } = await setup();
    await admin.post(`/linkedin/drafts/${draftId}/metrics`, {});
    const body = await page();
    assert.match(body, /Por fórmula de gancho/);
    assert.match(body, /Por tipo de contenido/);
  });
});

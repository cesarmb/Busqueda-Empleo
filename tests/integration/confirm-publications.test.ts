// 003, research R3 y FR-008: la revisión periódica confirma con Publora si un post programado salió. Solo lee y no
// cuesta; sin confirmación nunca se marca Publicado.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { nodeRandom } from "../../src/adapters/system.js";
import { createStudioDraftsRepo } from "../../src/storage/repositories/studio-drafts.js";
import { createStudioSchedulesRepo } from "../../src/storage/repositories/studio-schedules.js";
import { FakeHttpClient, response, SequentialIdGenerator } from "../helpers/fakes.js";
import { fixtureText } from "../helpers/fixture.js";
import { ADMIN_EMAIL, fullApp, TEST_CONFIG } from "../helpers/full-app.js";

const API = "https://api.publora.com/api/v1";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ok = (file: string, status = 200) => response(status, fixtureText(`publora/${file}`));
const TEXT = "Hace 30 días dejé de aplicar a ciegas. Armé un portal que compara 215 vacantes con mi CV.";

async function scheduled() {
  const http = new FakeHttpClient()
    .on(`${API}/platform-connections`, ok("platform-connections.json"))
    .on(`${API}/create-post`, ok("create-post.json"));
  const w = fullApp({ http });
  const admin = await w.login(ADMIN_EMAIL);
  const adminId = String(w.db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN_EMAIL)?.id);
  await admin.post("/connect/publora", { key: "sk_publora_prueba_1234" });
  await admin.post("/connect/publora/account", { platformId: "linkedin-Ab12Cd34" });
  const created = await admin.post("/linkedin/drafts", { destination: "quality", text: TEXT });
  const id = new URL(String(created.headers.location), "http://x").searchParams.get("draft") ?? "";
  await admin.post(`/linkedin/drafts/${id}/approve-exception`, {
    text: TEXT,
    reason: "Lo reviso yo, va así.",
  });
  // Mañana a las 09:00 en México: 15:00 UTC del 27 de noviembre.
  await admin.post(`/linkedin/drafts/${id}/schedule`, { date: "2026-11-27", time: "09:00", confirm: "yes" });
  const cipher = createCipher(TEST_CONFIG.dataEncryptionKey, nodeRandom);
  const drafts = createStudioDraftsRepo(w.db, w.clock, new SequentialIdGenerator("d"), cipher);
  const schedules = createStudioSchedulesRepo(w.db, w.clock, new SequentialIdGenerator("s"));
  const gets = () => http.requests.filter((r) => r.url === `${API}/get-post/pg_001`).length;
  return { w, http, admin, adminId, id, drafts, schedules, gets };
}

describe("confirmar que un post salió", () => {
  it("antes de su hora no se revisa", async () => {
    const { w, gets } = await scheduled();
    await w.app.confirmPublications();
    assert.equal(gets(), 0);
  });

  it("publicado: la tarjeta pasa a Publicado con su enlace y la fecha real", async () => {
    const { w, http, admin, adminId, id, drafts, schedules } = await scheduled();
    http.on(`${API}/get-post/pg_001`, ok("get-post-published.json"));
    w.clock.advance(DAY);
    const result = await w.app.confirmPublications();
    assert.equal(result.published, 1);
    assert.equal(drafts.get(adminId, id)?.status, "published");
    const s = schedules.get(adminId, schedules.listForUser(adminId)[0]?.id ?? "");
    assert.equal(s?.status, "published");
    assert.equal(s?.postedUrn, "urn:li:share:7300000000000000001");
    assert.equal(s?.publishedAt, "2026-12-01T14:15:04.000Z");
    const page = String(
      (await (await w.login(ADMIN_EMAIL)).get("/linkedin?phase=quality&week=2026-11-23")).body,
    );
    assert.ok(page.includes("https://www.linkedin.com/feed/update/urn:li:share:7300000000000000001/"));
    void admin;
  });

  it("fallido: sigue en Aprobado con el motivo", async () => {
    const { w, http, adminId, id, drafts, schedules } = await scheduled();
    http.on(`${API}/get-post/pg_001`, ok("get-post-failed.json"));
    w.clock.advance(DAY);
    assert.equal((await w.app.confirmPublications()).failed, 1);
    assert.equal(drafts.get(adminId, id)?.status, "approved");
    const [s] = schedules.listForUser(adminId);
    assert.equal(s?.status, "failed");
    assert.match(s?.lastError ?? "", /LinkedIn rejected the post/);
  });

  it("sin respuesta queda sin confirmar y se vuelve a revisar; nunca se marca Publicado", async () => {
    const { w, http, adminId, id, drafts, schedules, gets } = await scheduled();
    http.on(`${API}/get-post/pg_001`, response(503, "{}"), ok("get-post-published.json"));
    w.clock.advance(DAY);
    assert.equal((await w.app.confirmPublications()).unconfirmed, 1);
    assert.equal(schedules.listForUser(adminId)[0]?.status, "unconfirmed");
    assert.equal(drafts.get(adminId, id)?.status, "approved");
    w.clock.advance(HOUR);
    assert.equal((await w.app.confirmPublications()).published, 1);
    assert.equal(gets(), 2);
  });

  it("después de 7 días sin confirmar deja de revisarse", async () => {
    const { w, http, gets } = await scheduled();
    http.on(`${API}/get-post/pg_001`, response(503, "{}"));
    w.clock.advance(8 * DAY);
    await w.app.confirmPublications();
    assert.equal(gets(), 0);
  });

  it("una llave vencida no se reintenta sola y la conexión queda vencida", async () => {
    const { w, http, adminId, schedules, gets } = await scheduled();
    http.on(`${API}/get-post/pg_001`, ok("error-401.json", 401));
    w.clock.advance(DAY);
    await w.app.confirmPublications();
    assert.equal(
      w.db.prepare("SELECT status FROM connections WHERE tool = 'publora'").get()?.status,
      "expired",
    );
    await w.app.confirmPublications();
    assert.equal(gets(), 1, "sin llave vigente no se vuelve a llamar");
    assert.equal(schedules.listForUser(adminId)[0]?.status, "scheduled");
  });
});

// 003, historia 1 (FR-001 a FR-009): programar un post aprobado con Publora. Nada se programa sin la confirmación de
// ese post, nunca al momento, y sin el permiso "Publicar en LinkedIn" la persona sigue en copiar y pegar.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { nodeRandom } from "../../src/adapters/system.js";
import { createAuditRepo } from "../../src/storage/repositories/audit.js";
import { createStudioDraftsRepo } from "../../src/storage/repositories/studio-drafts.js";
import { createStudioSchedulesRepo } from "../../src/storage/repositories/studio-schedules.js";
import { FakeHttpClient, response, SequentialIdGenerator } from "../helpers/fakes.js";
import { fixtureText } from "../helpers/fixture.js";
import { ADMIN_EMAIL, fullApp, TEST_CONFIG } from "../helpers/full-app.js";

const API = "https://api.publora.com/api/v1";
const KEY = "sk_publora_prueba_1234";
const TEXT = "Hace 30 días dejé de aplicar a ciegas. Armé un portal que compara 215 vacantes con mi CV.";
const ok = (file: string, status = 200) => response(status, fixtureText(`publora/${file}`));

function publoraHttp() {
  return new FakeHttpClient()
    .on(`${API}/platform-connections`, ok("platform-connections.json"))
    .on(`${API}/create-post`, ok("create-post.json"))
    .on(`${API}/update-post/pg_001`, ok("update-post.json"))
    .on(`${API}/get-post/pg_001`, ok("get-post-scheduled.json"))
    .on(`${API}/delete-post/pg_001`, ok("delete-post.json"));
}

const publoraCalls = (http: FakeHttpClient) => http.requests.filter((r) => r.url.startsWith(API));

async function setup(options: { connect?: boolean; http?: FakeHttpClient } = {}) {
  const http = options.http ?? publoraHttp();
  const w = fullApp({ http });
  const admin = await w.login(ADMIN_EMAIL);
  const adminId = String(w.db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN_EMAIL)?.id);
  if (options.connect !== false) {
    await admin.post("/connect/publora", { key: KEY });
    await admin.post("/connect/publora/account", { platformId: "linkedin-Ab12Cd34" });
  }
  const cipher = createCipher(TEST_CONFIG.dataEncryptionKey, nodeRandom);
  const drafts = createStudioDraftsRepo(w.db, w.clock, new SequentialIdGenerator("d"), cipher);
  const schedules = createStudioSchedulesRepo(w.db, w.clock, new SequentialIdGenerator("s"));
  /** Un borrador aprobado (con excepción, para no depender de la nota). */
  const approved = async (text = TEXT) => {
    const created = await admin.post("/linkedin/drafts", { destination: "quality", text });
    const id = new URL(String(created.headers.location), "http://x").searchParams.get("draft") ?? "";
    await admin.post(`/linkedin/drafts/${id}/approve-exception`, { text, reason: "Lo reviso yo, va así." });
    return id;
  };
  http.requests.length = 0;
  return { w, http, admin, adminId, drafts, schedules, approved };
}

// El reloj de prueba empieza el jueves 26 de noviembre de 2026 a las 12:00 en México.
const TOMORROW = { date: "2026-11-27", time: "09:00" };

describe("conectar Publora", () => {
  it("valida la llave, la guarda y deja elegir solo una cuenta de LinkedIn de esa llave (FR-001, FR-002)", async () => {
    const { w, admin, http } = await setup({ connect: false });
    assert.equal((await admin.post("/connect/publora", { key: KEY })).status, 303);
    const page = String((await admin.get("/connect")).body);
    assert.ok(
      page.includes("Cesar Ejemplo") && page.includes("Otra cuenta"),
      "muestra las cuentas para elegir",
    );
    assert.ok(!page.includes("Cesar en X"), "solo las de LinkedIn");
    assert.equal(
      (await admin.post("/connect/publora/account", { platformId: "linkedin-ajena" })).status,
      422,
    );
    assert.equal(
      (await admin.post("/connect/publora/account", { platformId: "linkedin-Ab12Cd34" })).status,
      303,
    );
    assert.ok(
      !JSON.stringify(w.db.prepare("SELECT * FROM connections").all()).includes(KEY),
      "llave cifrada",
    );
    assert.ok(publoraCalls(http).every((r) => r.headers?.["x-publora-key"] === KEY));
  });

  it("una llave que Publora rechaza no se guarda", async () => {
    const http = new FakeHttpClient().on(`${API}/platform-connections`, ok("error-401.json", 401));
    const { admin } = await setup({ connect: false, http });
    const res = await admin.post("/connect/publora", { key: "mala" });
    assert.equal(res.status, 422);
    assert.match(String(res.body), /Publora no aceptó/);
  });
});

describe("programar un post aprobado", () => {
  it("la pantalla de confirmación muestra el texto, la cuenta y la hora propuesta, sin programar nada (FR-005)", async () => {
    const { admin, http, approved } = await setup();
    const id = await approved();
    const body = String((await admin.get(`/linkedin?phase=quality&draft=${id}&schedule=1`)).body);
    assert.ok(body.includes(TEXT));
    assert.ok(body.includes("Cesar Ejemplo"));
    assert.match(body, /se publica en LinkedIn/);
    assert.match(
      body,
      /name="date" type="date" value="2026-11-27"/,
      "propone mañana, el siguiente día hábil",
    );
    assert.equal(publoraCalls(http).length, 0);
  });

  it("sin confirm=yes no se llama a Publora (constitución 1.1.0)", async () => {
    const { admin, http, approved, schedules, adminId } = await setup();
    const id = await approved();
    const res = await admin.post(`/linkedin/drafts/${id}/schedule`, TOMORROW);
    assert.equal(res.status, 422);
    assert.equal(publoraCalls(http).length, 0);
    assert.equal(schedules.current(adminId, id), undefined);
  });

  it("confirmado, se programa en UTC, la tarjeta lo dice y queda en la auditoría sin el texto", async () => {
    const { w, admin, http, approved, schedules, adminId } = await setup();
    const id = await approved();
    const res = await admin.post(`/linkedin/drafts/${id}/schedule`, { ...TOMORROW, confirm: "yes" });
    assert.equal(res.status, 303);
    const [create] = publoraCalls(http);
    assert.equal(create?.url, `${API}/create-post`);
    assert.deepEqual(JSON.parse(create?.body ?? "{}").scheduledTime, "2026-11-27T15:00:00.000Z");
    assert.equal(schedules.current(adminId, id)?.status, "scheduled");
    const board = String((await admin.get("/linkedin?phase=quality")).body);
    assert.match(board, /Programado para vie 27 nov, 09:00/);
    const audit = createAuditRepo(w.db, w.clock, new SequentialIdGenerator("a")).list();
    const entry = audit.find((a) => a.action === "studio_post_scheduled");
    assert.equal(entry?.target, id);
    assert.ok(!JSON.stringify(audit).includes("dejé de aplicar"), "la auditoría no guarda el texto");
  });

  it("no programa un borrador sin aprobar (FR-003)", async () => {
    const { admin, http } = await setup();
    const created = await admin.post("/linkedin/drafts", { destination: "quality", text: TEXT });
    const id = new URL(String(created.headers.location), "http://x").searchParams.get("draft") ?? "";
    const res = await admin.post(`/linkedin/drafts/${id}/schedule`, { ...TOMORROW, confirm: "yes" });
    assert.equal(res.status, 422);
    assert.match(String(res.body), /aprueba/i);
    assert.equal(publoraCalls(http).length, 0);
  });

  it("rechaza una hora a menos de 10 minutos sin llamar a Publora", async () => {
    const { admin, http, approved } = await setup();
    const id = await approved();
    const res = await admin.post(`/linkedin/drafts/${id}/schedule`, {
      date: "2026-11-26",
      time: "12:05",
      confirm: "yes",
    });
    assert.equal(res.status, 422);
    assert.match(String(res.body), /10 minutos/);
    assert.equal(publoraCalls(http).length, 0);
  });

  it("reprograma y cancela; cancelado vuelve a Aprobado (FR-007)", async () => {
    const { admin, http, approved, schedules, drafts, adminId } = await setup();
    const id = await approved();
    await admin.post(`/linkedin/drafts/${id}/schedule`, { ...TOMORROW, confirm: "yes" });
    assert.equal(
      (await admin.post(`/linkedin/drafts/${id}/reschedule`, { date: "2026-11-27", time: "10:30" })).status,
      422,
      "sin confirm=yes",
    );
    assert.equal(
      (
        await admin.post(`/linkedin/drafts/${id}/reschedule`, {
          date: "2026-11-27",
          time: "10:30",
          confirm: "yes",
        })
      ).status,
      303,
    );
    assert.equal(schedules.current(adminId, id)?.scheduledAt, "2026-11-27T16:30:00.000Z");
    assert.equal((await admin.post(`/linkedin/drafts/${id}/unschedule`, { confirm: "yes" })).status, 303);
    assert.equal(schedules.current(adminId, id), undefined);
    assert.equal(drafts.get(adminId, id)?.status, "approved");
    assert.deepEqual(
      publoraCalls(http).map((r) => `${r.method ?? "GET"} ${r.url.replace(API, "")}`),
      ["POST /create-post", "PUT /update-post/pg_001", "GET /get-post/pg_001", "DELETE /delete-post/pg_001"],
    );
  });

  it("editar el texto de un post programado lo cancela y le quita la aprobación (FR-003)", async () => {
    const { admin, approved, schedules, drafts, adminId, http } = await setup();
    const id = await approved();
    await admin.post(`/linkedin/drafts/${id}/schedule`, { ...TOMORROW, confirm: "yes" });
    await admin.post(`/linkedin/drafts/${id}`, { text: `${TEXT} Cambio de última hora.` });
    assert.equal(schedules.current(adminId, id), undefined);
    assert.equal(drafts.get(adminId, id)?.status, "quality");
    assert.ok(publoraCalls(http).some((r) => r.method === "DELETE"));
  });

  it("dos posts a la misma hora se permiten con un aviso", async () => {
    const { admin, approved } = await setup();
    const first = await approved();
    const second = await approved(`${TEXT} Otro.`);
    await admin.post(`/linkedin/drafts/${first}/schedule`, { ...TOMORROW, confirm: "yes" });
    const body = String((await admin.get(`/linkedin?phase=quality&draft=${second}&schedule=1`)).body);
    assert.match(body, /salen juntos/);
  });

  it("cada error de Publora se explica y el borrador sigue aprobado; una llave rechazada queda vencida", async () => {
    const http = publoraHttp().on(`${API}/create-post`, ok("error-scheduled-limit.json", 403));
    const { admin, approved, drafts, adminId, w } = await setup({ http });
    const id = await approved();
    const limit = await admin.post(`/linkedin/drafts/${id}/schedule`, { ...TOMORROW, confirm: "yes" });
    assert.equal(limit.status, 422);
    assert.match(String(limit.body), /límite de tu plan de Publora \(3 de 3\)/);
    assert.equal(drafts.get(adminId, id)?.status, "approved");

    http.on(`${API}/create-post`, ok("error-401.json", 401));
    const expired = await admin.post(`/linkedin/drafts/${id}/schedule`, { ...TOMORROW, confirm: "yes" });
    assert.equal(expired.status, 409);
    assert.match(String(expired.body), /Tu llave de Publora ya no sirve/);
    assert.equal(
      w.db.prepare("SELECT status FROM connections WHERE tool = 'publora'").get()?.status,
      "expired",
    );
  });
});

describe("sin el permiso Publicar en LinkedIn", () => {
  it("no puede conectar Publora ni programar, y no ve el botón", async () => {
    const { w, admin, http } = await setup();
    await admin.post("/admin/users", { email: "ana@b.mx", name: "Ana", role: "user" });
    const ana = await w.login("ana@b.mx");
    assert.equal((await ana.post("/connect/publora", { key: KEY })).status, 403);
    const created = await ana.post("/linkedin/drafts", { destination: "quality", text: TEXT });
    const id = new URL(String(created.headers.location), "http://x").searchParams.get("draft") ?? "";
    await ana.post(`/linkedin/drafts/${id}/approve-exception`, {
      text: TEXT,
      reason: "Lo reviso yo, va así.",
    });
    assert.equal(
      (await ana.post(`/linkedin/drafts/${id}/schedule`, { ...TOMORROW, confirm: "yes" })).status,
      403,
    );
    const page = String((await ana.get(`/linkedin?phase=quality&draft=${id}`)).body);
    assert.ok(!page.includes("Programar"));
    assert.ok(page.includes("Copiar texto"), "sigue en copiar y pegar");
    assert.equal(publoraCalls(http).length, 0);
  });

  it("sin Publora conectado, programar responde 409 con el camino a Conectar", async () => {
    const { admin, approved } = await setup({ connect: false });
    const id = await approved();
    const res = await admin.post(`/linkedin/drafts/${id}/schedule`, { ...TOMORROW, confirm: "yes" });
    assert.equal(res.status, 409);
    assert.match(String(res.body), /Conectar/);
  });
});

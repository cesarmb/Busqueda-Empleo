// 002, historia 3 (FR-009 a FR-012): el plan semanal crea las tarjetas del tablero y viaja como plan.md.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { nodeRandom } from "../../src/adapters/system.js";
import { createStudioDraftsRepo } from "../../src/storage/repositories/studio-drafts.js";
import { createStudioWeeksRepo } from "../../src/storage/repositories/studio-weeks.js";
import { appRequest } from "../helpers/app.js";
import { SequentialIdGenerator } from "../helpers/fakes.js";
import { ADMIN_EMAIL, fullApp, TEST_CONFIG } from "../helpers/full-app.js";
import { multipartBody } from "../helpers/multipart.js";

const WEEK = "2026-11-30";

function planForm(overrides: Record<string, string> = {}): Record<string, string> {
  const fields: Record<string, string> = { week: WEEK };
  for (let i = 0; i < 7; i += 1) fields[`day${i}_mode`] = "engage";
  Object.assign(fields, {
    day1_mode: "post",
    day1_pillar: "Prueba",
    day1_formula: "F4",
    day1_time: "08:15",
    day1_language: "es",
    day1_topic: "Dejé de aplicar a ciegas",
    day3_mode: "post",
    day3_pillar: "Opinión",
    day3_formula: "F10",
    day3_time: "18:00",
    day3_language: "en",
    day3_topic: "Why blind applying fails",
    day6_mode: "post",
    day6_pillar: "Historia",
    day6_formula: "F21",
    day6_time: "09:30",
    day6_language: "es",
    day6_topic: "El portal que armé",
    acc0_group: "reach",
    acc0_name: "Ana López",
    acc0_url: "https://www.linkedin.com/in/ana",
    acc5_group: "peer",
    acc5_name: "Luis",
    acc8_group: "buyer",
    acc8_name: "Globex RH",
  });
  return { ...fields, ...overrides };
}

async function setup() {
  const w = fullApp();
  const admin = await w.login(ADMIN_EMAIL);
  const adminId = String(w.db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN_EMAIL)?.id);
  const cipher = createCipher(TEST_CONFIG.dataEncryptionKey, nodeRandom);
  const drafts = createStudioDraftsRepo(w.db, w.clock, new SequentialIdGenerator("d"), cipher);
  const weeks = createStudioWeeksRepo(w.db, w.clock, new SequentialIdGenerator("w"), cipher);
  return { w, admin, adminId, drafts, weeks };
}

describe("plan semanal", () => {
  it("guardar el plan crea una tarjeta en Plan por cada día con post (FR-012)", async () => {
    const { admin, adminId, drafts, weeks } = await setup();
    const res = await admin.post("/linkedin/plan", planForm());
    assert.equal(res.status, 303);
    assert.match(String(res.headers.location), /phase=strategy&week=2026-11-30/);
    assert.equal(weeks.get(adminId, WEEK)?.accounts.length, 3);
    const cards = drafts.listForWeek(adminId, WEEK);
    assert.deepEqual(
      cards.map((c) => [c.dayIndex, c.status, c.formulaId, c.language, c.content.idea]),
      [
        [1, "plan", "F4", "es", "Dejé de aplicar a ciegas"],
        [3, "plan", "F10", "en", "Why blind applying fails"],
        [6, "plan", "F21", "es", "El portal que armé"],
      ],
    );
    const body = String((await admin.get(`/linkedin?week=${WEEK}`)).body);
    assert.match(body, /data-column="plan">[\s\S]*Dejé de aplicar a ciegas/);
    assert.ok(body.includes("plan listo · 3 cuentas"));
  });

  it("volver a guardar no duplica tarjetas; un día que pasa a solo interactuar quita su tarjeta en Plan", async () => {
    const { admin, adminId, drafts } = await setup();
    await admin.post("/linkedin/plan", planForm());
    await admin.post("/linkedin/plan", planForm({ day3_mode: "engage", day1_formula: "F7" }));
    const cards = drafts.listForWeek(adminId, WEEK);
    assert.deepEqual(
      cards.map((c) => [c.dayIndex, c.formulaId]),
      [
        [1, "F7"],
        [6, "F21"],
      ],
    );
  });

  it("un plan inválido no se guarda y explica qué corregir", async () => {
    const { admin, adminId, weeks } = await setup();
    const res = await admin.post("/linkedin/plan", planForm({ day1_time: "25:99" }));
    assert.equal(res.status, 422);
    assert.match(String(res.body), /hora/i);
    assert.equal(weeks.get(adminId, WEEK), undefined);
  });

  it("abrir una tarjeta lleva a Creación con su fórmula e idioma, y avanza a Borrador al guardarla", async () => {
    const { admin, adminId, drafts } = await setup();
    await admin.post("/linkedin/plan", planForm());
    const card = drafts.listForWeek(adminId, WEEK).find((c) => c.dayIndex === 3);
    const page = String((await admin.get(`/linkedin?phase=create&week=${WEEK}&draft=${card?.id}`)).body);
    assert.match(page, /<option value="F10" selected>/);
    assert.match(page, /<option value="en" selected>/);
    await admin.post(`/linkedin/drafts/${card?.id}`, { text: "My first draft. Written by hand. No AI." });
    assert.equal(drafts.get(adminId, card?.id ?? "")?.status, "draft");
  });

  it("exporta e importa plan.md sin perder nada (FR-011, SC-005)", async () => {
    const { w, admin, adminId, weeks, drafts } = await setup();
    await admin.post("/linkedin/plan", planForm());
    const exported = await admin.get(`/linkedin/plan.md?week=${WEEK}`);
    assert.equal(exported.status, 200);
    assert.match(String(exported.headers["content-type"]), /text\/markdown/);
    assert.match(
      String(exported.headers["content-disposition"]),
      /attachment; filename="plan-2026-11-30\.md"/,
    );
    const md = String(exported.body);
    const original = weeks.get(adminId, WEEK);

    // A otra semana, por archivo.
    const boundary = "----plan";
    const target = "2026-12-07";
    const res = await w.app.router.handle(
      appRequest("POST", "/linkedin/plan/import", {
        cookie: admin.cookie,
        form: { _csrf: admin.csrf, week: target },
        headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
        body: multipartBody(
          boundary,
          { _csrf: admin.csrf, week: target },
          { name: "file", filename: "plan.md", type: "text/markdown", data: new TextEncoder().encode(md) },
        ),
      }),
    );
    assert.equal(res.status, 200, String(res.body));
    assert.deepEqual(weeks.get(adminId, target), original);
    assert.equal(drafts.listForWeek(adminId, target).length, 3, "la semana importada tiene sus tarjetas");
    assert.match(String(res.body), /Plan importado/);
  });

  it("muestra la semana pedida y deja ir a la anterior y a la siguiente", async () => {
    const { admin } = await setup();
    const body = String((await admin.get(`/linkedin?week=${WEEK}`)).body);
    assert.ok(body.includes("Semana del 2026-11-30 al 2026-12-06"));
    assert.ok(body.includes("week=2026-11-23"));
    assert.ok(body.includes("week=2026-12-07"));
  });

  it("el tablero marca como atrasada una tarjeta del plan cuyo día ya pasó", async () => {
    const { w, admin } = await setup();
    await admin.post("/linkedin/plan", planForm());
    // El reloj de prueba empieza el jueves 26 de noviembre; 9 días después es el sábado 5 de diciembre.
    w.clock.advance(9 * 86_400_000);
    // La sesión vence en ese tiempo: se vuelve a entrar.
    const again = await w.login(ADMIN_EMAIL);
    const body = String((await again.get(`/linkedin?week=${WEEK}`)).body);
    assert.ok(body.includes("atrasada"));
  });
});

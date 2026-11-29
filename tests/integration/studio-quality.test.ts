// 002, historia 1 (FR-020 a FR-026): el Centro de calidad por rutas. Nada llama a la IA ni publica.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { nodeRandom } from "../../src/adapters/system.js";
import type { RankingProvider } from "../../src/domain/ranking-provider.js";
import { createStudioDraftsRepo } from "../../src/storage/repositories/studio-drafts.js";
import { SequentialIdGenerator } from "../helpers/fakes.js";
import { ADMIN_EMAIL, fullApp, TEST_CONFIG } from "../helpers/full-app.js";

export const HUMAN =
  "Hace 30 días dejé de aplicar a ciegas. Armé un portal que lee 215 vacantes de OCC, LinkedIn e Indeed y las " +
  "compara con mi CV. ¿El resultado? Tres entrevistas en dos semanas, contra cero en todo octubre. No fue magia. " +
  "Me equivoqué dos veces con el ranking y tuve que reescribir la parte de Java 25 un domingo a las 2 de la " +
  "mañana. Lo volvería a hacer.";

export const MACHINE =
  "En el mundo actual — sin lugar a dudas — la búsqueda de empleo es crucial. Es fundamental adaptarse a los " +
  "cambios. Cabe destacar que la innovación es clave. En este sentido, es importante potenciar nuestras habilidades.";

async function setup() {
  let aiCalls = 0;
  const gemini: RankingProvider = {
    id: "gemini",
    validateKey: async () => true,
    rank: async () => {
      aiCalls += 1;
      return { ok: false, error: "unavailable" };
    },
  };
  const w = fullApp({ aiProviders: new Map([["gemini", gemini]]) });
  const admin = await w.login(ADMIN_EMAIL);
  await admin.post("/connect/ai/gemini", { key: "AIza-prueba-1234" });
  const requestsBefore = w.http.requests.length;
  const adminId = String(w.db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN_EMAIL)?.id);
  const drafts = createStudioDraftsRepo(
    w.db,
    w.clock,
    new SequentialIdGenerator("d"),
    createCipher(TEST_CONFIG.dataEncryptionKey, nodeRandom),
  );
  const paste = async (text: string) => {
    const res = await admin.post("/linkedin/drafts", { text, destination: "quality" });
    assert.equal(res.status, 303);
    const id = new URL(String(res.headers.location), "http://x").searchParams.get("draft") ?? "";
    return id;
  };
  return {
    w,
    admin,
    adminId,
    drafts,
    paste,
    noAi: () => {
      assert.equal(aiCalls, 0, "no se llamó a la IA");
      assert.equal(w.http.requests.length, requestsBefore, "ninguna petición hacia afuera");
    },
  };
}

describe("Centro de calidad", () => {
  it("POST /linkedin/score devuelve la calificación del contrato sin guardar nada", async () => {
    const { w, admin, noAi } = await setup();
    const res = await admin.post("/linkedin/score", { text: MACHINE });
    assert.equal(res.status, 200);
    assert.match(String(res.headers["content-type"]), /application\/json/);
    const score = JSON.parse(String(res.body));
    for (const key of ["total", "burstiness", "specificity", "slop", "fingerprint", "voice"])
      assert.equal(typeof score[key], "number", key);
    assert.equal(score.language, "es");
    assert.equal(score.approvable, false);
    assert.ok(Array.isArray(score.missing) && score.missing.length > 0);
    assert.ok(score.marks.some((m: { kind: string }) => m.kind === "cliche"));
    assert.equal(Number(w.db.prepare("SELECT COUNT(*) AS n FROM studio_drafts").get()?.n), 0);
    noAi();
  });

  it("pegar en Calidad crea el borrador ya calificado y lo abre", async () => {
    const { admin, adminId, drafts, paste, noAi } = await setup();
    const id = await paste(MACHINE);
    const draft = drafts.get(adminId, id);
    assert.equal(draft?.status, "quality");
    assert.equal(draft?.language, "es");
    assert.equal(draft?.content.text, MACHINE);
    assert.ok(draft?.scoreTotal !== null && (draft?.scoreTotal ?? 100) < 70);
    const body = String((await admin.get(`/linkedin?phase=quality&draft=${id}`)).body);
    assert.ok(body.includes('id="quality-text"'));
    assert.ok(body.includes("sin lugar a dudas"));
    noAi();
  });

  it("no aprueba directo un texto que no cumple y dice qué le falta (FR-025)", async () => {
    const { admin, adminId, drafts, paste } = await setup();
    const id = await paste(MACHINE);
    const res = await admin.post(`/linkedin/drafts/${id}/approve`);
    assert.equal(res.status, 422);
    assert.match(String(res.body), /debe ser 70 o más|debe ser 55 o más/);
    assert.equal(drafts.get(adminId, id)?.status, "quality");
  });

  it("aprueba un texto que cumple, recalculando en el servidor (FR-025, FR-026)", async () => {
    const { admin, adminId, drafts, paste, noAi } = await setup();
    const id = await paste(HUMAN);
    const res = await admin.post(`/linkedin/drafts/${id}/approve`);
    assert.equal(res.status, 303, String(res.body));
    const draft = drafts.get(adminId, id);
    assert.equal(draft?.status, "approved");
    assert.ok(draft?.approvedAt);
    assert.equal(draft?.exceptionReason, null);
    const body = String((await admin.get(`/linkedin?phase=quality&draft=${id}`)).body);
    assert.ok(body.includes('id="copy-text"'), "se puede copiar");
    noAi();
  });

  it("aprueba con excepción solo con un motivo de 5 a 200 caracteres (FR-025a)", async () => {
    const { admin, adminId, drafts, paste } = await setup();
    const id = await paste(MACHINE);
    assert.equal((await admin.post(`/linkedin/drafts/${id}/approve-exception`, { reason: "" })).status, 422);
    assert.equal(
      (await admin.post(`/linkedin/drafts/${id}/approve-exception`, { reason: "ok" })).status,
      422,
    );
    const long = "x".repeat(201);
    assert.equal(
      (await admin.post(`/linkedin/drafts/${id}/approve-exception`, { reason: long })).status,
      422,
    );
    assert.equal(drafts.get(adminId, id)?.status, "quality");

    const res = await admin.post(`/linkedin/drafts/${id}/approve-exception`, {
      reason: "Es una cita textual del reclutador",
    });
    assert.equal(res.status, 303);
    const draft = drafts.get(adminId, id);
    assert.equal(draft?.status, "approved");
    assert.equal(draft?.exceptionReason, "Es una cita textual del reclutador");
    assert.ok(String((await admin.get("/linkedin?phase=quality")).body).includes("con excepción"));
  });

  it("limpiar lo mecánico guarda el texto sin rayas ni invisibles (FR-024)", async () => {
    const { admin, adminId, drafts, paste } = await setup();
    const id = await paste("Trabajé duro — y valió la pena.​ Fue largo. Muy largo.");
    assert.equal((await admin.post(`/linkedin/drafts/${id}/clean`)).status, 303);
    assert.equal(
      drafts.get(adminId, id)?.content.text,
      "Trabajé duro, y valió la pena. Fue largo. Muy largo.",
    );
  });

  it("editar un borrador aprobado lo regresa a Calidad sin aprobación", async () => {
    const { admin, adminId, drafts, paste } = await setup();
    const id = await paste(HUMAN);
    await admin.post(`/linkedin/drafts/${id}/approve`);
    assert.equal((await admin.post(`/linkedin/drafts/${id}`, { text: `${HUMAN} Una más.` })).status, 303);
    const draft = drafts.get(adminId, id);
    assert.equal(draft?.status, "quality");
    assert.equal(draft?.approvedAt, null);
  });

  it("marca a mano Publicado y Medido solo desde Aprobado; borrar lo quita", async () => {
    const { admin, adminId, drafts, paste } = await setup();
    const id = await paste(HUMAN);
    assert.equal((await admin.post(`/linkedin/drafts/${id}/status`, { status: "published" })).status, 422);
    await admin.post(`/linkedin/drafts/${id}/approve`);
    assert.equal((await admin.post(`/linkedin/drafts/${id}/status`, { status: "published" })).status, 303);
    assert.equal((await admin.post(`/linkedin/drafts/${id}/status`, { status: "measured" })).status, 303);
    assert.equal(drafts.get(adminId, id)?.status, "measured");
    assert.equal((await admin.post(`/linkedin/drafts/${id}/status`, { status: "otro" })).status, 422);
    assert.equal((await admin.post(`/linkedin/drafts/${id}/delete`)).status, 303);
    assert.equal(drafts.get(adminId, id), undefined);
  });

  it("los borradores de otra persona responden 404", async () => {
    const { w, admin, paste } = await setup();
    const id = await paste(HUMAN);
    await admin.post("/admin/users", { email: "ana@b.mx", name: "Ana", role: "user" });
    const ana = await w.login("ana@b.mx");
    for (const path of [
      `/linkedin/drafts/${id}/approve`,
      `/linkedin/drafts/${id}/clean`,
      `/linkedin/drafts/${id}`,
    ]) {
      assert.equal((await ana.post(path, { text: "x" })).status, 404, path);
    }
    assert.equal((await ana.get(`/linkedin?draft=${id}`)).status, 404);
  });
});

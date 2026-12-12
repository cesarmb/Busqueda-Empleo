// 002, historia 2 (FR-013 a FR-019): Creación por rutas. La IA solo se llama con "Generar" y con el consentimiento
// del estudio vigente (constitución 1.1.0); si falla, no se pierde nada de lo escrito.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { nodeRandom } from "../../src/adapters/system.js";
import type { RankingError, RankingProvider } from "../../src/domain/ranking-provider.js";
import type {
  DraftRequest,
  PostDraft,
  StudioOutcome,
  StudioWriter,
} from "../../src/domain/studio/writer-port.js";
import { createStudioDraftsRepo } from "../../src/storage/repositories/studio-drafts.js";
import { type FakeClock, SequentialIdGenerator } from "../helpers/fakes.js";
import { ADMIN_EMAIL, fullApp, TEST_CONFIG } from "../helpers/full-app.js";

const DRAFT: PostDraft = {
  hooks: [
    "Hace 30 días dejé de aplicar a ciegas.",
    "Tres entrevistas en dos semanas.",
    "Cero respuestas en octubre.",
  ],
  body: "Armé un portal que lee 215 vacantes y las compara con mi CV. Ahora trabajo con Globex.",
};

async function setup(options: { connect?: boolean } = {}) {
  const requests: DraftRequest[] = [];
  let next: StudioOutcome<PostDraft>[] = [];
  const gemini: RankingProvider & StudioWriter = {
    id: "gemini",
    validateKey: async () => true,
    rank: async () => ({ ok: false, error: "unavailable" }),
    draftPost: async (_key, request) => {
      requests.push(request);
      return next.shift() ?? { ok: true, value: DRAFT };
    },
    nextQuestion: async () => ({ ok: false, error: "unavailable" }),
    draftComments: async () => ({ ok: false, error: "unavailable" }),
    draftReply: async () => ({ ok: false, error: "unavailable" }),
    scoreProfile: async () => ({ ok: false, error: "unavailable" }),
    proposeProfile: async () => ({ ok: false, error: "unavailable" }),
    classifyPeople: async () => ({ ok: false, error: "unavailable" }),
  };
  const w = fullApp({ aiProviders: new Map([["gemini", gemini]]) });
  const admin = await w.login(ADMIN_EMAIL);
  if (options.connect !== false) await admin.post("/connect/ai/gemini", { key: "AIza-prueba-1234" });
  const adminId = String(w.db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN_EMAIL)?.id);
  const drafts = createStudioDraftsRepo(
    w.db,
    w.clock,
    new SequentialIdGenerator("d"),
    createCipher(TEST_CONFIG.dataEncryptionKey, nodeRandom),
  );
  const create = async (
    form: Record<string, string> = { idea: "Dejé de aplicar a ciegas", formula: "F4" },
  ) => {
    const res = await admin.post("/linkedin/drafts", { language: "es", ...form });
    assert.equal(res.status, 303);
    return new URL(String(res.headers.location), "http://x").searchParams.get("draft") ?? "";
  };
  return {
    w,
    admin,
    adminId,
    drafts,
    create,
    requests,
    failWith: (...errors: RankingError[]) => {
      next = errors.map((error) => ({ ok: false, error }));
    },
  };
}

describe("Creación", () => {
  it("crea un borrador con su idea, fórmula e idioma y lo abre en Creación", async () => {
    const { admin, adminId, drafts, create } = await setup();
    const id = await create();
    const draft = drafts.get(adminId, id);
    assert.equal(draft?.status, "draft");
    assert.equal(draft?.formulaId, "F4");
    assert.equal(draft?.content.idea, "Dejé de aplicar a ciegas");
    const body = String((await admin.get(`/linkedin?phase=create&draft=${id}`)).body);
    assert.ok(body.includes("Confesión con fecha"), "el selector muestra las fórmulas en español");
    assert.ok(body.includes("Dejé de aplicar a ciegas"));
  });

  it("sin el consentimiento del estudio, Generar no llama a la IA aunque esté el del ranking (FR-015, FR-015a)", async () => {
    const { admin, create, requests } = await setup();
    const id = await create();
    assert.equal((await admin.post(`/linkedin/drafts/${id}/generate`)).status, 409);
    await admin.post("/cv/consent", { provider: "gemini" });
    const res = await admin.post(`/linkedin/drafts/${id}/generate`);
    assert.equal(res.status, 409);
    assert.match(String(res.body), /consentimiento/i);
    assert.equal(requests.length, 0, "cero llamadas a la IA");
  });

  it("con consentimiento, una llamada trae 3 ganchos y el borrador, y marca los datos sin respaldo (FR-014, FR-016)", async () => {
    const { admin, adminId, drafts, create, requests } = await setup();
    await admin.post("/linkedin/consent");
    const id = await create();
    assert.equal((await admin.post(`/linkedin/drafts/${id}/generate`)).status, 303);
    assert.equal(requests.length, 1);
    assert.equal(requests[0]?.formula.id, "F4");
    assert.equal(requests[0]?.language, "es");
    const draft = drafts.get(adminId, id);
    assert.equal(draft?.content.hooks.length, 3);
    assert.equal(draft?.content.chosenHook, 0);
    assert.ok(draft?.content.text.startsWith(DRAFT.hooks[0] ?? "x"));
    assert.ok(draft?.content.text.includes(DRAFT.body));
    // "30" sale del gancho y "215" y Globex del cuerpo: ninguno está en la idea, la voz ni las historias.
    assert.deepEqual(draft?.content.unsupported, ["30", "215", "Globex"]);
  });

  it("elegir otro gancho, editar a mano, ver la vista previa y enviar a Calidad no llaman a la IA (FR-017 a FR-019)", async () => {
    const { admin, adminId, drafts, create, requests } = await setup();
    await admin.post("/linkedin/consent");
    const id = await create();
    await admin.post(`/linkedin/drafts/${id}/generate`);
    assert.equal(requests.length, 1);

    assert.equal((await admin.post(`/linkedin/drafts/${id}`, { chosenHook: "2" })).status, 303);
    assert.ok(drafts.get(adminId, id)?.content.text.startsWith(DRAFT.hooks[2] ?? "x"));
    assert.equal(drafts.get(adminId, id)?.content.chosenHook, 2);

    const body = String((await admin.get(`/linkedin?phase=create&draft=${id}`)).body);
    assert.ok(body.includes("…ver más"), "vista previa con el corte");
    await admin.post(`/linkedin/drafts/${id}`, { text: "Mi propio texto. Escrito a mano. Sin IA." });
    assert.equal((await admin.post(`/linkedin/drafts/${id}/to-quality`)).status, 303);
    const draft = drafts.get(adminId, id);
    assert.equal(draft?.status, "quality");
    assert.notEqual(draft?.scoreTotal, null);
    const quality = String((await admin.get(`/linkedin?phase=quality&draft=${id}`)).body);
    assert.ok(quality.includes("Globex"), "los datos sin respaldo se ven en Calidad");
    assert.equal(requests.length, 1, "ninguna llamada de más");
  });

  it("si la IA falla, la idea, la fórmula y el texto quedan iguales y se puede reintentar (caso borde)", async () => {
    const { w, admin, adminId, drafts, create, requests, failWith } = await setup();
    await admin.post("/linkedin/consent");
    const id = await create();
    await admin.post(`/linkedin/drafts/${id}`, { text: "Lo que llevaba escrito." });
    for (const [error, message] of [
      ["no_credit", /saldo o cuota/],
      ["invalid_output", /incompleto|inválido/],
    ] as const) {
      failWith(error);
      const res = await admin.post(`/linkedin/drafts/${id}/generate`);
      assert.equal(res.status, 503, error);
      assert.match(String(res.body), message, error);
      const draft = drafts.get(adminId, id);
      assert.equal(draft?.content.idea, "Dejé de aplicar a ciegas");
      assert.equal(draft?.formulaId, "F4");
      assert.equal(draft?.content.text, "Lo que llevaba escrito.");
    }
    // "No disponible" se reintenta dos veces (5 s y 15 s) antes de rendirse.
    const before = requests.length;
    failWith("unavailable", "unavailable", "unavailable");
    assert.equal((await admin.post(`/linkedin/drafts/${id}/generate`)).status, 503);
    assert.equal(requests.length - before, 3);
    assert.deepEqual((w.clock as FakeClock).sleeps.slice(-2), [5_000, 15_000]);
    // Y se puede reintentar.
    assert.equal((await admin.post(`/linkedin/drafts/${id}/generate`)).status, 303);
  });

  it("abre una tarjeta del plan en Creación", async () => {
    const { admin, adminId, drafts } = await setup();
    const card = drafts.create(adminId, {
      weekStart: "2026-11-23",
      dayIndex: 1,
      status: "plan",
      language: "en",
      formulaId: "F10",
      content: {
        idea: "Why I stopped blind applying",
        hooks: [],
        chosenHook: null,
        text: "",
        unsupported: [],
      },
    });
    const res = await admin.post("/linkedin/drafts", { card: card.id });
    assert.equal(res.status, 303);
    assert.match(String(res.headers.location), new RegExp(`phase=create.*draft=${card.id}`));
    assert.equal(drafts.get(adminId, card.id)?.status, "draft");
  });

  it("sin IA conectada se puede escribir a mano y Generar no llama a nada", async () => {
    const { admin, adminId, drafts, create, requests } = await setup({ connect: false });
    const id = await create();
    const page = String((await admin.get(`/linkedin?phase=create&draft=${id}`)).body);
    assert.match(page, /href="\/connect"/);
    await admin.post(`/linkedin/drafts/${id}`, { text: "A mano. Sin IA. Funciona." });
    assert.equal(drafts.get(adminId, id)?.content.text, "A mano. Sin IA. Funciona.");
    assert.equal((await admin.post(`/linkedin/drafts/${id}/generate`)).status, 409);
    assert.equal(requests.length, 0);
  });
});

// 002, historia 4 (FR-005 a FR-008): perfil de voz con voice.md, entrevista que gasta saldo solo con consentimiento
// del estudio y Story Bank que los borradores usan.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { nodeRandom } from "../../src/adapters/system.js";
import type { RankingError, RankingProvider } from "../../src/domain/ranking-provider.js";
import type {
  DraftRequest,
  InterviewQuestion,
  InterviewRequest,
  StudioOutcome,
  StudioWriter,
} from "../../src/domain/studio/writer-port.js";
import { createStudioStoriesRepo } from "../../src/storage/repositories/studio-stories.js";
import { createStudioVoicesRepo } from "../../src/storage/repositories/studio-voices.js";
import { appRequest } from "../helpers/app.js";
import { SequentialIdGenerator } from "../helpers/fakes.js";
import { ADMIN_EMAIL, fullApp, TEST_CONFIG } from "../helpers/full-app.js";
import { multipartBody } from "../helpers/multipart.js";

const QUESTION: InterviewQuestion = {
  topic: "turning_point",
  question: "¿Cuál fue el momento en que decidiste dejar la banca?",
};

const VOICE_FORM = {
  whoIAm: "Desarrollador Java backend",
  audience: "Reclutadores de tecnología",
  tone: "Directo",
  wordsIUse: "Java, microservicios",
  wordsIAvoid: "sinergia",
  topics: "IA, empleo",
};

async function setup(options: { consent?: boolean } = {}) {
  const interviews: InterviewRequest[] = [];
  const drafts: DraftRequest[] = [];
  let next: StudioOutcome<InterviewQuestion>[] = [];
  const gemini: RankingProvider & StudioWriter = {
    id: "gemini",
    validateKey: async () => true,
    rank: async () => ({ ok: false, error: "unavailable" }),
    draftPost: async (_key, request) => {
      drafts.push(request);
      return { ok: true, value: { hooks: ["Uno", "Dos", "Tres"], body: "Cuerpo." } };
    },
    nextQuestion: async (_key, request) => {
      interviews.push(request);
      return next.shift() ?? { ok: true, value: QUESTION };
    },
    draftComments: async () => ({ ok: false, error: "unavailable" }),
    draftReply: async () => ({ ok: false, error: "unavailable" }),
    scoreProfile: async () => ({ ok: false, error: "unavailable" }),
    proposeProfile: async () => ({ ok: false, error: "unavailable" }),
    classifyPeople: async () => ({ ok: false, error: "unavailable" }),
  };
  const w = fullApp({ aiProviders: new Map([["gemini", gemini]]) });
  const admin = await w.login(ADMIN_EMAIL);
  await admin.post("/connect/ai/gemini", { key: "AIza-prueba-1234" });
  if (options.consent !== false) await admin.post("/linkedin/consent", {});
  const adminId = String(w.db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN_EMAIL)?.id);
  const cipher = createCipher(TEST_CONFIG.dataEncryptionKey, nodeRandom);
  const voices = createStudioVoicesRepo(w.db, w.clock, cipher);
  const stories = createStudioStoriesRepo(w.db, w.clock, new SequentialIdGenerator("s"), cipher);
  return {
    w,
    admin,
    adminId,
    voices,
    stories,
    interviews,
    drafts,
    failWith: (...errors: RankingError[]) => {
      next = errors.map((error) => ({ ok: false, error }));
    },
  };
}

describe("perfil de voz", () => {
  it("se guarda, se exporta como voice.md y se importa igual", async () => {
    const { w, admin, adminId, voices } = await setup();
    const saved = await admin.post("/linkedin/voice", VOICE_FORM);
    assert.equal(saved.status, 303);
    assert.match(String(saved.headers.location), /phase=strategy/);
    const voice = voices.get(adminId);
    assert.deepEqual(voice?.wordsIUse, ["Java", "microservicios"]);

    const exported = await admin.get("/linkedin/voice.md");
    assert.equal(exported.status, 200);
    assert.match(String(exported.headers["content-type"]), /text\/markdown/);
    assert.match(String(exported.headers["content-disposition"]), /attachment; filename="voice\.md"/);

    await admin.post("/linkedin/voice", { ...VOICE_FORM, tone: "Otro", wordsIUse: "" });
    const boundary = "----voz";
    const md = `${String(exported.body)}\nUna línea suelta\n`;
    const res = await w.app.router.handle(
      appRequest("POST", "/linkedin/voice/import", {
        cookie: admin.cookie,
        form: { _csrf: admin.csrf },
        headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
        body: multipartBody(
          boundary,
          { _csrf: admin.csrf },
          { name: "file", filename: "voice.md", type: "text/markdown", data: new TextEncoder().encode(md) },
        ),
      }),
    );
    assert.equal(res.status, 200, String(res.body));
    assert.match(String(res.body), /Voz importada/);
    assert.match(String(res.body), /Una línea suelta/, "informa lo que no reconoció");
    assert.deepEqual(voices.get(adminId), voice);
  });

  it("una voz inválida no se guarda", async () => {
    const { admin, adminId, voices } = await setup();
    const res = await admin.post("/linkedin/voice", { ...VOICE_FORM, tone: "a".repeat(1001) });
    assert.equal(res.status, 422);
    assert.equal(voices.get(adminId), undefined);
    assert.equal((await admin.get("/linkedin/voice.md")).status, 404);
  });
});

describe("entrevista y Story Bank", () => {
  it("sin el consentimiento del estudio responde 409 y no llama a la IA", async () => {
    const { admin, interviews } = await setup({ consent: false });
    const res = await admin.post("/linkedin/interview", {});
    assert.equal(res.status, 409);
    assert.match(String(res.body), /consentimiento/i);
    assert.equal(interviews.length, 0);
  });

  it("con él hace una sola llamada y muestra la pregunta para responderla", async () => {
    const { admin, interviews } = await setup();
    const res = await admin.post("/linkedin/interview", {});
    assert.equal(res.status, 200);
    assert.equal(interviews.length, 1);
    assert.equal(interviews[0]?.language, "es");
    const body = String(res.body);
    assert.ok(body.includes(QUESTION.question));
    assert.match(body, /name="topic" value="turning_point"/);
  });

  it("guardar la respuesta crea la historia; la siguiente pregunta la guarda y manda los temas cubiertos", async () => {
    const { admin, adminId, stories, interviews } = await setup();
    const first = await admin.post("/linkedin/stories", {
      topic: "number",
      question: "¿Qué lograste?",
      answer: "Bajé el despliegue de 45 a 6 minutos en Acme",
    });
    assert.equal(first.status, 303);
    await admin.post("/linkedin/interview", {
      topic: "role",
      question: "¿Cuál era tu rol?",
      answer: "Líder técnico de 5 personas",
    });
    const saved = stories.list(adminId);
    assert.deepEqual(
      saved.map((s) => s.topic),
      ["role", "number"],
    );
    assert.deepEqual([...(interviews[0]?.coveredTopics ?? [])].sort(), ["number", "role"]);
    assert.ok(interviews[0]?.recentQuestions.includes("¿Cuál era tu rol?"));
  });

  it("si la IA falla, la pregunta y la respuesta en curso no se pierden", async () => {
    const { admin, adminId, stories, failWith } = await setup();
    failWith("unavailable", "unavailable", "unavailable");
    const res = await admin.post("/linkedin/interview", {
      topic: "role",
      question: "¿Cuál era tu rol?",
      answer: "Líder técnico de 5 personas",
    });
    assert.equal(res.status, 503);
    const body = String(res.body);
    assert.ok(body.includes("¿Cuál era tu rol?"));
    assert.ok(body.includes("Líder técnico de 5 personas"));
    assert.equal(stories.list(adminId).length, 0, "no se guarda dos veces: queda en el formulario");
  });

  it("una historia se edita y se borra, y el borrador usa la voz y las historias vigentes", async () => {
    const { admin, adminId, stories, drafts } = await setup();
    await admin.post("/linkedin/voice", VOICE_FORM);
    await admin.post("/linkedin/stories", { topic: "number", answer: "45 a 6 minutos" });
    await admin.post("/linkedin/stories", { topic: "role", answer: "Líder técnico" });
    const [latest, older] = stories.list(adminId);
    await admin.post(`/linkedin/stories/${older?.id}`, { topic: "number", answer: "45 a 4 minutos" });
    await admin.post(`/linkedin/stories/${latest?.id}/delete`, {});
    assert.deepEqual(
      stories.list(adminId).map((s) => s.answer),
      ["45 a 4 minutos"],
    );
    assert.equal((await admin.post("/linkedin/stories/no-existe/delete", {})).status, 404);

    const created = await admin.post("/linkedin/drafts", { idea: "Mi idea", formula: "F4", language: "es" });
    const id = new URL(String(created.headers.location), "http://x").searchParams.get("draft");
    await admin.post(`/linkedin/drafts/${id}/generate`, {});
    assert.equal(drafts.length, 1);
    assert.equal(drafts[0]?.voice?.whoIAm, "Desarrollador Java backend");
    assert.deepEqual(
      drafts[0]?.stories.map((s) => s.answer),
      ["45 a 4 minutos"],
    );
  });

  it("la pantalla de Estrategia muestra la voz y las historias", async () => {
    const { admin } = await setup();
    await admin.post("/linkedin/voice", VOICE_FORM);
    await admin.post("/linkedin/stories", { topic: "number", answer: "45 a 6 minutos" });
    const body = String((await admin.get("/linkedin?phase=strategy")).body);
    assert.ok(body.includes("Desarrollador Java backend"));
    assert.ok(body.includes("45 a 6 minutos"));
    assert.ok(body.includes("Siguiente pregunta"));
  });
});

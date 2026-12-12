// 003, constitución 1.1.0, FR-026 y SC-001: recorre CADA ruta 💲 (gasta saldo) y 📣 (publica) del contrato. Sin
// confirm=yes responde 422 y la IA, Apify y Publora no reciben ninguna llamada. La lista sale del contrato: una ruta
// nueva marcada ahí entra sola a esta prueba, y una que falte en el sitio la hace fallar.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createOpenRouterProvider } from "../../src/adapters/ai/openrouter.js";
import { createCipher } from "../../src/adapters/crypto.js";
import { nodeRandom } from "../../src/adapters/system.js";
import type { RankingProvider } from "../../src/domain/ranking-provider.js";
import type { StudioWriter } from "../../src/domain/studio/writer-port.js";
import { createStudioInteractionsRepo } from "../../src/storage/repositories/studio-interactions.js";
import { createStudioReceivedRepo } from "../../src/storage/repositories/studio-received.js";
import { FakeClock, FakeHttpClient, response, SequentialIdGenerator } from "../helpers/fakes.js";
import { fixtureText } from "../helpers/fixture.js";
import { ADMIN_EMAIL, fullApp, TEST_CONFIG } from "../helpers/full-app.js";

const CONTRACT = "specs/003-linkedin-studio-publish/contracts/http-routes.md";
const EXTERNAL = /^https:\/\/(api\.(publora\.com|apify\.com)|openrouter\.ai)\//;

/** Las rutas POST marcadas 💲 o 📣 en el contrato de la 003. */
function guardedRoutes(): string[] {
  const out: string[] = [];
  for (const line of readFileSync(CONTRACT, "utf8").split("\n")) {
    const m = /^\| POST \| `([^`]+)` (💲|📣)/.exec(line);
    if (m?.[1] !== undefined) out.push(m[1]);
  }
  return out;
}

/** La IA del estudio: Gemini falso que cuenta llamadas, o el adaptador real de OpenRouter sobre el HTTP falso (004). */
async function setup(ai: "gemini" | "openrouter" = "gemini") {
  let aiCalls = 0;
  const fail = async () => {
    aiCalls += 1;
    return { ok: false as const, error: "unavailable" as const };
  };
  const gemini: RankingProvider & StudioWriter = {
    id: "gemini",
    validateKey: async () => true,
    rank: fail,
    draftPost: fail,
    nextQuestion: fail,
    draftComments: fail,
    draftReply: fail,
    classifyPeople: fail,
    scoreProfile: fail,
    proposeProfile: fail,
  };
  const http = new FakeHttpClient()
    .on(
      "https://api.publora.com/api/v1/platform-connections",
      response(200, fixtureText("publora/platform-connections.json")),
    )
    .on("https://api.apify.com/v2/users/me", response(200, JSON.stringify({ data: { id: "u1" } })))
    .on("https://openrouter.ai/api/v1/key", response(200, fixtureText("openrouter/key.json")))
    .on(
      "https://openrouter.ai/api/v1/models/acme/lector-1/endpoints",
      response(200, fixtureText("openrouter/endpoints-ok.json")),
    )
    .on("https://openrouter.ai/api/v1/endpoints/zdr", response(200, fixtureText("openrouter/zdr.json")));
  const openRouter = createOpenRouterProvider({ http, clock: new FakeClock(), siteUrl: "https://x" });
  const w = fullApp({
    http,
    aiProviders: ai === "gemini" ? new Map([["gemini", gemini]]) : new Map([["openrouter", openRouter]]),
  });
  const admin = await w.login(ADMIN_EMAIL);
  if (ai === "gemini") await admin.post("/connect/ai/gemini", { key: "AIza-prueba-1234" });
  else {
    const res = await admin.post("/connect/ai/openrouter", {
      key: "sk-or-v1-prueba",
      model: "acme/lector-1",
    });
    assert.equal(res.status, 303, "OpenRouter quedó conectado");
  }
  await admin.post("/linkedin/consent", {});
  await admin.post("/connect/apify", { token: "apify_api_prueba" });
  await admin.post("/connect/publora", { key: "sk_publora_prueba" });
  await admin.post("/connect/publora/account", { platformId: "linkedin-Ab12Cd34" });

  // Datos reales para cada ruta: un borrador aprobado, otro publicado con su URN, una interacción, un comentario
  // recibido y una persona sin clasificar. Así cada ruta llega hasta su revisión de confirm=yes.
  const text = "Hace 30 días dejé de aplicar a ciegas. Armé un portal que compara 215 vacantes con mi CV.";
  const draftOf = async () => {
    const created = await admin.post("/linkedin/drafts", { destination: "quality", text });
    const id = new URL(String(created.headers.location), "http://x").searchParams.get("draft") ?? "";
    await admin.post(`/linkedin/drafts/${id}/approve-exception`, { text, reason: "Lo reviso yo, va así." });
    return id;
  };
  const approved = await draftOf();
  const published = await draftOf();
  const userId = String(w.db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN_EMAIL)?.id);
  const now = w.clock.now().toISOString();
  w.db
    .prepare(
      `INSERT INTO studio_schedules (id, user_id, draft_id, post_group_id, scheduled_at, status, idempotency_key, posted_urn, permalink, published_at, created_at, updated_at)
       VALUES ('sch1', ?, ?, 'pg', ?, 'scheduled', 'k', NULL, NULL, NULL, ?, ?),
              ('sch2', ?, ?, 'pg2', ?, 'published', 'k2', 'urn:li:share:7300000000000000001', NULL, ?, ?, ?)`,
    )
    .run(userId, approved, now, now, now, userId, published, now, now, now, now);
  w.db.prepare("UPDATE studio_drafts SET status = 'published' WHERE id = ?").run(published);
  const cipher = createCipher(TEST_CONFIG.dataEncryptionKey, nodeRandom);
  const interaction = createStudioInteractionsRepo(
    w.db,
    w.clock,
    new SequentialIdGenerator("int"),
    cipher,
  ).create(userId, {
    weekStart: "2026-11-23",
    kind: "comment",
    targetUrn: "urn:li:activity:7300000000000000555",
    parentCommentUrn: null,
    accountIndex: null,
    content: { sourceText: "Post ajeno", options: ["Uno"], text: "Uno" },
  });
  createStudioReceivedRepo(w.db, w.clock, new SequentialIdGenerator("rec"), cipher).upsertMany(
    userId,
    published,
    [
      {
        commentUrn: "urn:li:comment:(urn:li:share:7300000000000000001,7)",
        authorName: "Luis",
        authorHeadline: "Backend",
        authorUrl: null,
        text: "¿Qué usaste?",
        commentedAt: now,
        replied: false,
      },
    ],
  );
  const receivedId = String(w.db.prepare("SELECT id FROM studio_received_comments").get()?.id);
  http.requests.length = 0;

  /** El id real que corresponde a cada ruta del contrato. */
  const concrete = (path: string) =>
    path
      .replace("/drafts/:id/schedule", `/drafts/${approved}/schedule`)
      .replace("/drafts/:id/reschedule", `/drafts/${approved}/reschedule`)
      .replace("/drafts/:id/unschedule", `/drafts/${approved}/unschedule`)
      .replace("/drafts/:id/", `/drafts/${published}/`)
      .replace("/interactions/:id/", `/interactions/${interaction.id}/`)
      .replace("/received/:id/", `/received/${receivedId}/`);
  const form: Record<string, string> = {
    url: "https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000555/",
    sourceText: "Un post de otra persona.",
    account: "0",
    date: "2026-11-27",
    time: "09:00",
    text: "¿Cuánto tardaron en mover el primer servicio?",
  };
  return { admin, http, concrete, form, aiCalls: () => aiCalls };
}

describe("ninguna acción con costo o hacia afuera ocurre sin confirm=yes", () => {
  it("el contrato marca todas las rutas que gastan o publican", () => {
    const routes = guardedRoutes();
    for (const path of [
      "/linkedin/drafts/:id/schedule",
      "/linkedin/interactions/:id/publish",
      "/linkedin/community/draft",
      "/linkedin/drafts/:id/engagers",
      "/linkedin/drafts/:id/metrics/apify",
    ])
      assert.ok(routes.includes(path), path);
    assert.ok(routes.length >= 12, `solo ${routes.length} rutas marcadas`);
  });

  for (const ai of ["gemini", "openrouter"] as const)
    it(`con ${ai}: cada ruta 💲 y 📣 responde 422 sin confirm=yes y no llama a la IA, a Apify ni a Publora`, async () => {
      const { admin, http, concrete, form, aiCalls } = await setup(ai);
      for (const path of guardedRoutes()) {
        const res = await admin.post(concrete(path), form);
        assert.equal(res.status, 422, `${path} → ${res.status}`);
        const external = http.requests.filter((r) => EXTERNAL.test(r.url));
        assert.deepEqual(
          external.map((r) => r.url),
          [],
          `${path} llamó afuera`,
        );
        assert.equal(aiCalls(), 0, `${path} llamó a la IA`);
      }
    });
});

// 006: la Fase 0 (Perfil). Guardar y ver nunca llaman a la IA; calificar y proponer solo con confirm=yes.
const PROFILE_CONTRACT = "specs/006-linkedin-profile-optimizer/contracts/http-routes.md";

function profileGuardedRoutes(): string[] {
  const out: string[] = [];
  for (const line of readFileSync(PROFILE_CONTRACT, "utf8").split("\n")) {
    const m = /^\| POST \| `([^`]+)` 💲/.exec(line);
    if (m?.[1] !== undefined) out.push(m[1]);
  }
  return out;
}

describe("006: la Fase 0 no gasta sin la acción explícita", () => {
  it("el contrato marca calificar y proponer", () => {
    assert.deepEqual(profileGuardedRoutes(), ["/linkedin/profile/score", "/linkedin/profile/propose"]);
  });

  for (const ai of ["gemini", "openrouter"] as const)
    it(`con ${ai}: ver y guardar no llaman; cada ruta 💲 sin confirm=yes responde 422 y no llama`, async () => {
      const { admin, http, aiCalls } = await setup(ai);
      const profile = {
        target: "Java Senior backend",
        headline: "Desarrollador Java",
        about: "Soy desarrollador Java con 8 años de experiencia.",
      };
      assert.equal((await admin.get("/linkedin?phase=profile")).status, 200);
      assert.equal((await admin.post("/linkedin/profile", profile)).status, 303);
      for (const path of profileGuardedRoutes()) {
        const res = await admin.post(path, profile);
        assert.equal(res.status, 422, `${path} → ${res.status}`);
      }
      assert.deepEqual(
        http.requests.filter((r) => EXTERNAL.test(r.url)).map((r) => r.url),
        [],
      );
      assert.equal(aiCalls(), 0);
    });
});

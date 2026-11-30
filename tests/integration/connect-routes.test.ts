import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { createPubloraService } from "../../src/adapters/publora.js";
import type { RankingProvider } from "../../src/domain/ranking-provider.js";
import { createConnectionsRepo } from "../../src/storage/repositories/connections.js";
import { createOAuthStatesRepo } from "../../src/storage/repositories/oauth-states.js";
import { createStudioSettingsRepo } from "../../src/storage/repositories/studio-settings.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { registerConnectRoutes, type SheetsAuth } from "../../src/web/handlers/connect.js";
import { createRouter } from "../../src/web/router.js";
import { createSessionStore, SESSION_COOKIE } from "../../src/web/session.js";
import { appRequest, cookieFrom } from "../helpers/app.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeHttpClient, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

function provider(id: RankingProvider["id"], validKey: string): RankingProvider {
  return {
    id,
    validateKey: async (key) => key === validKey,
    rank: async () => ({ ok: false, error: "unavailable" }),
  };
}

function setup() {
  const db = freshDb();
  const clock = new FakeClock();
  const random = new FakeRandom();
  const ids = new SequentialIdGenerator();
  const cipher = createCipher(Buffer.alloc(32, 9), random);
  const users = createUsersRepo(db, clock, ids);
  const sessions = createSessionStore({ db, clock, random, users, secureCookies: false });
  const connections = createConnectionsRepo(db, clock, ids, cipher);
  const states = createOAuthStatesRepo(db, clock, cipher);
  const revoked: string[] = [];
  const exchanged: string[] = [];
  const sheetsAuth: SheetsAuth = {
    authorizationUrl: (state, challenge) =>
      new URL(
        `https://accounts.google.com/o/oauth2/v2/auth?scope=${encodeURIComponent("https://www.googleapis.com/auth/drive.file")}&access_type=offline&state=${state}&code_challenge=${challenge}`,
      ),
    exchange: async (code, verifier) => {
      exchanged.push(`${code}:${verifier}`);
      return code === "bueno" ? "1//refresh-token-9876" : null;
    },
    revoke: async (token) => {
      revoked.push(token);
    },
  };
  const router = createRouter({
    resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
  });
  registerConnectRoutes(router, {
    connections,
    states,
    random,
    sheetsAuth,
    apify: { validateToken: async (t) => t === "apify_api_valido1234" },
    // Publora tiene su propia prueba (studio-schedule.test.ts); aquí no responde.
    publishing: createPubloraService({ http: new FakeHttpClient() }),
    settings: createStudioSettingsRepo(db, clock, cipher),
    aiProviders: new Map([
      ["anthropic", provider("anthropic", "sk-ant-valida-1111")],
      ["openai", provider("openai", "sk-valida-2222")],
      ["gemini", provider("gemini", "AIza-valida-3333")],
    ]),
  });
  const user = users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
  const s = sessions.create(user.id);
  const who = { cookie: cookieFrom(s.setCookie), csrf: s.csrfToken };
  const post = (path: string, form: Record<string, string> = {}) =>
    router.handle(appRequest("POST", path, { cookie: who.cookie, form: { _csrf: who.csrf, ...form } }));
  const page = async () => String((await router.handle(appRequest("GET", "/connect", who))).body);
  return { router, connections, revoked, exchanged, userId: user.id, who, post, page };
}

async function startSheets(w: ReturnType<typeof setup>): Promise<string> {
  const res = await w.router.handle(appRequest("GET", "/connect/google/start", w.who));
  assert.equal(res.status, 302);
  const url = new URL(res.headers.location ?? "");
  assert.equal(url.searchParams.get("scope"), "https://www.googleapis.com/auth/drive.file");
  assert.equal(url.searchParams.get("access_type"), "offline");
  return url.searchParams.get("state") ?? "";
}

describe("Conectar", () => {
  it("lista Google Sheets, Apify, Claude, ChatGPT y Gemini sin conectar", async () => {
    const body = await setup().page();
    for (const name of ["Google Sheets", "Apify", "Claude", "ChatGPT", "Gemini"])
      assert.match(body, new RegExp(name));
    assert.equal((body.match(/Sin conectar/g) ?? []).length, 5);
  });

  it("OAuth de Google Sheets con drive.file y offline, separado del inicio de sesión", async () => {
    const w = setup();
    const state = await startSheets(w);
    const res = await w.router.handle(
      appRequest("GET", `/connect/google/callback?state=${state}&code=bueno`, w.who),
    );
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, "/connect");
    assert.equal(w.connections.secretFor(w.userId, "google_sheets"), "1//refresh-token-9876");
    assert.equal(w.exchanged.length, 1);
    assert.match(await w.page(), /Google Sheets[\s\S]*?Conectada[\s\S]*?9876/);
  });

  it("una autorización cancelada deja 'sin conectar' y explica el motivo", async () => {
    const w = setup();
    const state = await startSheets(w);
    const res = await w.router.handle(
      appRequest("GET", `/connect/google/callback?state=${state}&error=access_denied`, w.who),
    );
    assert.equal(res.headers.location, "/connect?e=sheets_cancelled");
    assert.equal(w.connections.status(w.userId, "google_sheets"), undefined);
    const body = String(
      (await w.router.handle(appRequest("GET", "/connect?e=sheets_cancelled", w.who))).body,
    );
    assert.match(body, /Cancelaste la conexión con Google Sheets/);
  });

  it("un estado de OAuth reutilizado o ajeno no conecta nada", async () => {
    const w = setup();
    const state = await startSheets(w);
    await w.router.handle(appRequest("GET", `/connect/google/callback?state=${state}&code=bueno`, w.who));
    w.connections.remove(w.userId, "google_sheets");
    const again = await w.router.handle(
      appRequest("GET", `/connect/google/callback?state=${state}&code=bueno`, w.who),
    );
    assert.equal(again.headers.location, "/connect?e=sheets_expired");
    assert.equal(w.connections.status(w.userId, "google_sheets"), undefined);
  });

  it("Apify valida el token antes de guardarlo; uno inválido responde 422", async () => {
    const w = setup();
    assert.equal((await w.post("/connect/apify", { token: "apify_api_malo" })).status, 422);
    assert.equal(w.connections.status(w.userId, "apify"), undefined);
    const ok = await w.post("/connect/apify", { token: "apify_api_valido1234" });
    assert.equal(ok.status, 303);
    assert.equal(w.connections.secretFor(w.userId, "apify"), "apify_api_valido1234");
    const body = await w.page();
    assert.match(body, /Apify[\s\S]*?Conectada[\s\S]*?1234/);
    assert.doesNotMatch(body, /apify_api_valido/, "nunca se muestra el secreto completo");
  });

  it("las llaves de IA se validan con su proveedor; proveedor no permitido o llave inválida responden 422", async () => {
    const w = setup();
    assert.equal((await w.post("/connect/ai/mistral", { key: "x" })).status, 422);
    assert.equal((await w.post("/connect/ai/openai", { key: "sk-mala" })).status, 422);
    assert.equal((await w.post("/connect/ai/openai", { key: "sk-valida-2222" })).status, 303);
    assert.equal(w.connections.preferredAi(w.userId)?.provider, "openai", "el único queda preferido");
    assert.equal((await w.post("/connect/ai/gemini", { key: "AIza-valida-3333" })).status, 303);
    assert.equal(w.connections.preferredAi(w.userId)?.provider, "openai");
  });

  it("POST /connect/ai/preferred cambia el proveedor del ranking", async () => {
    const w = setup();
    await w.post("/connect/ai/openai", { key: "sk-valida-2222" });
    await w.post("/connect/ai/gemini", { key: "AIza-valida-3333" });
    assert.equal((await w.post("/connect/ai/preferred", { provider: "gemini" })).status, 303);
    assert.equal(w.connections.preferredAi(w.userId)?.provider, "gemini");
    assert.equal((await w.post("/connect/ai/preferred", { provider: "anthropic" })).status, 422);
    assert.match(await w.page(), /name="provider" value="gemini"[^>]*checked/);
  });

  it("desconectar Google Sheets revoca el token en Google y borra la conexión", async () => {
    const w = setup();
    const state = await startSheets(w);
    await w.router.handle(appRequest("GET", `/connect/google/callback?state=${state}&code=bueno`, w.who));
    assert.equal((await w.post("/connect/google_sheets/disconnect")).status, 303);
    assert.deepEqual(w.revoked, ["1//refresh-token-9876"]);
    assert.equal(w.connections.status(w.userId, "google_sheets"), undefined);
    assert.equal((await w.post("/connect/inventada/disconnect")).status, 422);
  });

  it("una conexión caducada se muestra como 'Caducada' con el botón para reconectar", async () => {
    const w = setup();
    await w.post("/connect/apify", { token: "apify_api_valido1234" });
    w.connections.markExpired(w.userId, "apify");
    const body = await w.page();
    assert.match(body, /Apify[\s\S]*?Caducada/);
    assert.match(body, /Reconectar/);
  });

  it("junto a Conectar/Desconectar hay una guía para cada herramienta con llave; Google Sheets no la necesita", async () => {
    const body = await setup().page();
    const count = (text: string) => body.split(text).length - 1;
    for (const [slug, name] of [
      ["apify", "Apify"],
      ["anthropic", "Claude (Anthropic)"],
      ["openai", "ChatGPT (OpenAI)"],
      ["gemini", "Gemini (Google)"],
    ]) {
      assert.equal(
        count(
          `<a class="button secondary" href="/connect/guide/${slug}" target="_blank" rel="noopener">Ver guía<span class="visually-hidden"> de ${name} (se abre en otra pestaña)</span></a>`,
        ),
        1,
        slug,
      );
    }
    assert.equal(count("Ver guía"), 4);
    assert.equal(count("/connect/guide/google"), 0);
  });

  it("cada guía explica los pasos con los enlaces oficiales y el costo", async () => {
    const w = setup();
    const expected: Record<string, string[]> = {
      apify: ["https://console.apify.com/settings/integrations", "Create a new token", "US$5"],
      anthropic: [
        "https://platform.claude.com/settings/keys",
        "https://platform.claude.com/settings/billing",
        "Create key",
        "Buy credits",
        "sk-ant-",
      ],
      openai: ["https://platform.openai.com/api-keys", "https://platform.openai.com/account/billing", "US$5"],
      gemini: ["https://aistudio.google.com/api-keys", "Create API key", "Set up billing"],
    };
    for (const [slug, texts] of Object.entries(expected)) {
      const res = await w.router.handle(appRequest("GET", `/connect/guide/${slug}`, w.who));
      assert.equal(res.status, 200, slug);
      const body = String(res.body);
      for (const text of texts) assert.ok(body.includes(text), `${slug}: ${text}`);
      assert.ok(body.includes('<ol class="guide-steps">'), slug);
      assert.ok(body.includes('href="/connect"'), `${slug}: vuelve a Conectar`);
      // Los enlaces externos abren aparte y no mandan la página de origen.
      const external = body.match(/<a [^>]*href="https:[^"]*"[^>]*>/g) ?? [];
      assert.ok(external.length >= 2, `${slug}: enlaces oficiales`);
      for (const link of external)
        assert.ok(link.includes('target="_blank" rel="noopener noreferrer"'), link);
    }
  });

  it("una guía que no existe responde 404", async () => {
    const w = setup();
    for (const slug of ["google_sheets", "otra"]) {
      const res = await w.router.handle(appRequest("GET", `/connect/guide/${slug}`, w.who));
      assert.equal(res.status, 404, slug);
    }
  });
});

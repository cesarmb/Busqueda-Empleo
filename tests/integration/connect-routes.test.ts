import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createOpenRouterProvider } from "../../src/adapters/ai/openrouter.js";
import { createCipher } from "../../src/adapters/crypto.js";
import { createPubloraService } from "../../src/adapters/publora.js";
import type { HttpResponse } from "../../src/domain/ports.js";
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
import { FakeClock, FakeHttpClient, FakeRandom, response, SequentialIdGenerator } from "../helpers/fakes.js";
import { fixtureText } from "../helpers/fixture.js";

const OR = "https://openrouter.ai/api/v1";
const OR_KEY = "sk-or-v1-valida-4444";
const orFixture = (name: string, status = 200) => response(status, fixtureText(`openrouter/${name}.json`));

/** OpenRouter falso: una llave válida y tres modelos de ejemplo; lo demás no existe. */
function openRouterHttp(zdr: HttpResponse | (() => HttpResponse) = orFixture("zdr")) {
  return new FakeHttpClient()
    .on(`${OR}/key`, (req) =>
      req.headers?.authorization === `Bearer ${OR_KEY}` ? orFixture("key") : orFixture("error-401", 401),
    )
    .on(`${OR}/models/acme/lector-1/endpoints`, orFixture("endpoints-ok"))
    .on(`${OR}/models/acme/sin-pdf/endpoints`, orFixture("endpoints-no-file"))
    .on(`${OR}/models/acme/sin-privados/endpoints`, orFixture("endpoints-no-structured"))
    .on(`${OR}/models/acme/caido/endpoints`, () => {
      throw new Error("sin red");
    })
    .on(`${OR}/endpoints/zdr`, typeof zdr === "function" ? zdr : () => zdr)
    .onPrefix(`${OR}/models/`, orFixture("error-404", 404));
}

function provider(id: RankingProvider["id"], validKey: string): RankingProvider {
  return {
    id,
    validateKey: async (key) => key === validKey,
    rank: async () => ({ ok: false, error: "unavailable" }),
  };
}

function setup(options: { readonly zdr?: HttpResponse } = {}) {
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
  const orHttp = openRouterHttp(options.zdr);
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
    modelCatalog: createOpenRouterProvider({ http: orHttp, clock, siteUrl: "https://empleo.ejemplo.mx" }),
  });
  const user = users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
  const s = sessions.create(user.id);
  const who = { cookie: cookieFrom(s.setCookie), csrf: s.csrfToken };
  const post = (path: string, form: Record<string, string> = {}) =>
    router.handle(appRequest("POST", path, { cookie: who.cookie, form: { _csrf: who.csrf, ...form } }));
  const page = async () => String((await router.handle(appRequest("GET", "/connect", who))).body);
  return { router, connections, revoked, exchanged, userId: user.id, who, post, page, orHttp };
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
  it("lista Google Sheets, Apify, Claude, ChatGPT, Gemini y OpenRouter sin conectar", async () => {
    const body = await setup().page();
    for (const name of ["Google Sheets", "Apify", "Claude", "ChatGPT", "Gemini", "OpenRouter"])
      assert.match(body, new RegExp(name));
    assert.equal((body.match(/Sin conectar/g) ?? []).length, 6);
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
      ["openrouter", "OpenRouter"],
    ]) {
      assert.equal(
        count(
          `<a class="button secondary" href="/connect/guide/${slug}" target="_blank" rel="noopener">Ver guía<span class="visually-hidden"> de ${name} (se abre en otra pestaña)</span></a>`,
        ),
        1,
        slug,
      );
    }
    assert.equal(count("Ver guía"), 5);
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
      openrouter: [
        "https://openrouter.ai/settings/keys",
        "https://openrouter.ai/settings/credits",
        "https://openrouter.ai/settings/privacy",
        "https://openrouter.ai/models",
        ":free",
        "autor/modelo",
      ],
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

  describe("004: OpenRouter con el modelo que elige la persona", () => {
    const MESSAGES = {
      key: "OpenRouter rechazó tu llave. Revisa que la copiaste completa.",
      format: "Escribe el modelo como aparece en OpenRouter, por ejemplo autor/modelo.",
      free: "Los modelos gratuitos de OpenRouter no se aceptan: pueden guardar lo que envías. Elige uno de pago.",
      not_found: "Ese modelo no existe en OpenRouter; revisa cómo lo escribiste.",
      no_file_input:
        "Ese modelo no lee PDF por sí mismo, y el portal no manda tu CV por lectores intermedios. Elige otro.",
      no_private_endpoint:
        "Ese modelo no tiene servidores que cumplan la privacidad del portal (no guardar ni entrenar con tus datos) y la respuesta estricta. Elige otro.",
      privacy_unverifiable:
        "No pudimos confirmar con OpenRouter qué servidores no guardan tus datos, y sin eso el portal no envía nada. Revisa la privacidad de tu cuenta de OpenRouter o intenta más tarde.",
      unavailable: "OpenRouter no respondió. Intenta en unos minutos; no se guardó nada.",
    };

    it("conecta con un modelo que cumple: llave cifrada, modelo limpio y preferido si es la única IA", async () => {
      const w = setup();
      const res = await w.post("/connect/ai/openrouter", { key: ` ${OR_KEY} `, model: " Acme/Lector-1 " });
      assert.equal(res.status, 303);
      assert.deepEqual(w.connections.preferredAi(w.userId), {
        provider: "openrouter",
        credential: { apiKey: OR_KEY, model: "acme/lector-1" },
      });
      const body = await w.page();
      assert.match(body, /OpenRouter[\s\S]*?Conectada · termina en 4444/);
      assert.match(body, /acme\/lector-1/);
      assert.doesNotMatch(body, /sk-or-v1-valida/, "nunca se muestra la llave completa");
    });

    it("cada problema responde con su mensaje y no guarda nada", async () => {
      const cases: [Record<string, string>, number, string, HttpResponse?][] = [
        [{ key: "sk-or-v1-mala", model: "acme/lector-1" }, 422, MESSAGES.key],
        [{ key: OR_KEY, model: "" }, 422, MESSAGES.format],
        [{ key: OR_KEY, model: "lector-1" }, 422, MESSAGES.format],
        [{ key: OR_KEY, model: "acme/lector-1:free" }, 422, MESSAGES.free],
        [{ key: OR_KEY, model: "acme/no-existe" }, 422, MESSAGES.not_found],
        [{ key: OR_KEY, model: "acme/sin-pdf" }, 422, MESSAGES.no_file_input],
        [{ key: OR_KEY, model: "acme/sin-privados" }, 422, MESSAGES.no_private_endpoint],
        [
          { key: OR_KEY, model: "acme/lector-1" },
          422,
          MESSAGES.privacy_unverifiable,
          orFixture("error-403-management", 403),
        ],
        [{ key: OR_KEY, model: "acme/caido" }, 503, MESSAGES.unavailable],
      ];
      for (const [form, status, message, zdr] of cases) {
        const w = setup(zdr === undefined ? {} : { zdr });
        const res = await w.post("/connect/ai/openrouter", form);
        assert.equal(res.status, status, JSON.stringify(form));
        assert.ok(String(res.body).includes(message), `${JSON.stringify(form)}: ${message}`);
        assert.deepEqual(w.connections.list(w.userId), [], JSON.stringify(form));
      }
    });

    it("cambiar solo el modelo: misma revisión, sin volver a pegar la llave; sin conexión responde 409", async () => {
      const w = setup();
      assert.equal((await w.post("/connect/ai/openrouter/model", { model: "acme/lector-1" })).status, 409);
      await w.post("/connect/ai/openrouter", { key: OR_KEY, model: "acme/lector-1" });
      const bad = await w.post("/connect/ai/openrouter/model", { model: "acme/sin-pdf" });
      assert.equal(bad.status, 422);
      assert.ok(String(bad.body).includes(MESSAGES.no_file_input));
      assert.equal(w.connections.preferredAi(w.userId)?.credential.model, "acme/lector-1");
      assert.equal(
        (await w.post("/connect/ai/openrouter/model", { model: "Acme/Lector-1:nitro" })).status,
        303,
      );
      assert.deepEqual(w.connections.preferredAi(w.userId)?.credential, {
        apiKey: OR_KEY,
        model: "acme/lector-1:nitro",
      });
    });

    it("se puede elegir como proveedor del ranking junto a los demás (T022)", async () => {
      const w = setup();
      await w.post("/connect/ai/gemini", { key: "AIza-valida-3333" });
      await w.post("/connect/ai/openrouter", { key: OR_KEY, model: "acme/lector-1" });
      assert.match(await w.page(), /name="provider" value="openrouter"/);
      assert.equal((await w.post("/connect/ai/preferred", { provider: "openrouter" })).status, 303);
      assert.equal(w.connections.preferredAi(w.userId)?.provider, "openrouter");
    });

    it("desconectar borra la llave y el modelo", async () => {
      const w = setup();
      await w.post("/connect/ai/openrouter", { key: OR_KEY, model: "acme/lector-1" });
      assert.equal((await w.post("/connect/ai_openrouter/disconnect")).status, 303);
      assert.deepEqual(w.connections.list(w.userId), []);
    });

    it("conectar y cambiar el modelo nunca gasta: ninguna llamada a /chat/completions", async () => {
      const w = setup();
      await w.post("/connect/ai/openrouter", { key: OR_KEY, model: "acme/lector-1" });
      await w.post("/connect/ai/openrouter/model", { model: "acme/lector-1:nitro" });
      assert.ok(w.orHttp.requests.length > 0);
      assert.ok(w.orHttp.requests.every((r) => !r.url.includes("/chat/completions")));
    });

    it("la tarjeta pide llave y modelo con etiqueta; conectada muestra el modelo y cómo cambiarlo", async () => {
      const w = setup();
      const before = await w.page();
      assert.match(before, /<form method="post" action="\/connect\/ai\/openrouter"[\s\S]*?<\/form>/);
      const form =
        before.match(/<form method="post" action="\/connect\/ai\/openrouter"[\s\S]*?<\/form>/)?.[0] ?? "";
      assert.match(form, /<label>Llave de API\s*<input type="password" name="key"/);
      assert.match(form, /<label>Modelo \(autor\/modelo\)\s*<input type="text" name="model"[^>]*required/);
      await w.post("/connect/ai/openrouter", { key: OR_KEY, model: "acme/lector-1" });
      const after = await w.page();
      assert.match(after, /Modelo: <code>acme\/lector-1<\/code>/);
      assert.match(
        after,
        /<form method="post" action="\/connect\/ai\/openrouter\/model"[\s\S]*?<label>Cambiar modelo\s*<input type="text" name="model" value="acme\/lector-1"/,
      );
    });
  });
});

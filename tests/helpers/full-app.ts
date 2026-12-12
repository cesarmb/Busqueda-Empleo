// El sitio completo (createApp) con dobles: Google falso, proveedores de IA y portales sin red.
import type { PortalAdapter } from "../../src/adapters/portals/types.js";
import { nodeRandom } from "../../src/adapters/system.js";
import { createApp } from "../../src/app.js";
import type { Config } from "../../src/config.js";
import type { AiProvider, RankingProvider } from "../../src/domain/ranking-provider.js";
import { createLogger } from "../../src/logging.js";
import type { AppResponse } from "../../src/web/router.js";
import { appRequest, cookieFrom } from "./app.js";
import { freshDb } from "./db.js";
import { FakeClock, FakeHttpClient, SequentialIdGenerator } from "./fakes.js";

export const ADMIN_EMAIL = "admin@b.mx";

export const TEST_CONFIG: Config = {
  publicBaseUrl: new URL("https://empleo.ejemplo.mx"),
  googleClientId: "cliente.apps.googleusercontent.com",
  googleClientSecret: "secreto-de-google",
  dataEncryptionKey: Buffer.alloc(32, 9),
  seedAdminEmail: ADMIN_EMAIL,
  databasePath: ":memory:",
  openaiRankingModel: "gpt-test",
  geminiRankingModel: "gemini-test",
  isProduction: true,
};

export interface FullAppOptions {
  readonly aiProviders?: ReadonlyMap<AiProvider, RankingProvider>;
  readonly portalAdapters?: readonly PortalAdapter[];
  readonly http?: FakeHttpClient;
  readonly profileAiTimeoutMs?: number;
}

export function fullApp(options: FullAppOptions = {}) {
  const db = freshDb();
  const clock = new FakeClock();
  const logs: string[] = [];
  const http = options.http ?? new FakeHttpClient();
  const logger = createLogger(
    (line) => logs.push(line),
    () => clock.now(),
  );
  const app = createApp({
    config: TEST_CONFIG,
    db,
    clock,
    // Aleatoriedad real: muchas sesiones en una prueba no deben repetir su token.
    random: nodeRandom,
    ids: new SequentialIdGenerator("id"),
    logger,
    http,
    portalHttp: http,
    // Google falso: el código de autorización es el correo de la persona.
    google: {
      authorizationUrl: (state) => new URL(`https://accounts.google.com/o/oauth2/v2/auth?state=${state}`),
      emailFromCode: async (code) => code,
    },
    aiProviders: options.aiProviders ?? new Map(),
    portalAdapters: options.portalAdapters ?? [],
    ...(options.profileAiTimeoutMs === undefined ? {} : { profileAiTimeoutMs: options.profileAiTimeoutMs }),
  });

  /** Inicia sesión por el flujo real de /auth/google y devuelve un cliente con su cookie y token CSRF. */
  async function login(email: string) {
    const start = await app.router.handle(appRequest("GET", "/auth/google/start"));
    const state = new URL(String(start.headers.location)).searchParams.get("state") ?? "";
    const startCookie = cookieFrom(start.headers["set-cookie"]);
    const callback = await app.router.handle(
      appRequest("GET", `/auth/google/callback?state=${state}&code=${encodeURIComponent(email)}`, {
        cookie: startCookie,
      }),
    );
    const cookie = cookieFrom(callback.headers["set-cookie"]);
    if (cookie === "") throw new Error(`No se pudo iniciar sesión como ${email}`);
    const home = await app.router.handle(appRequest("GET", "/", { cookie }));
    const csrf = /name="_csrf" value="([^"]+)"/.exec(String(home.body))?.[1] ?? "";
    return client(cookie, csrf);
  }

  function client(cookie: string, csrf: string) {
    return {
      cookie,
      csrf,
      get: (path: string): Promise<AppResponse> => app.router.handle(appRequest("GET", path, { cookie })),
      post: (path: string, form: Record<string, string> = {}): Promise<AppResponse> =>
        app.router.handle(appRequest("POST", path, { cookie, form: { _csrf: csrf, ...form } })),
    };
  }

  const anonymous = client("", "");
  return { app, db, clock, logs, logger, http, login, anonymous };
}

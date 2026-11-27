import { fileURLToPath } from "node:url";
import { createClaudeProvider } from "./adapters/ai/claude.js";
import { createGeminiProvider } from "./adapters/ai/gemini.js";
import { createOpenAiProvider } from "./adapters/ai/openai.js";
import { createApifyClient } from "./adapters/apify.js";
import { createCipher } from "./adapters/crypto.js";
import {
  buildAuthorizationUrl,
  exchangeCodeForIdToken,
  googleJwks,
  verifyGoogleIdToken,
} from "./adapters/google/oidc.js";
import { createSheetsClient } from "./adapters/google/sheets.js";
import { createSheetsAuth } from "./adapters/google/sheets-auth.js";
import { createPoliteHttpClient, fetchTransport } from "./adapters/http-client.js";
import { computrabajoAdapter } from "./adapters/portals/computrabajo.js";
import { hirelineAdapter } from "./adapters/portals/hireline.js";
import { indeedAdapter } from "./adapters/portals/indeed.js";
import { linkedinAdapter } from "./adapters/portals/linkedin.js";
import { michaelPageAdapter } from "./adapters/portals/michael-page.js";
import { occAdapter } from "./adapters/portals/occ.js";
import { nodeRandom, systemClock, uuidIds } from "./adapters/system.js";
import { loadConfig } from "./config.js";
import { eraseUser } from "./domain/erase-user.js";
import type { AiProvider, RankingProvider } from "./domain/ranking-provider.js";
import { exportToSheets } from "./export/sheets-export.js";
import { createSearchQueue } from "./jobs/queue.js";
import { type RankDeps, rankingProviderFor, rankSearch } from "./jobs/rank-search.js";
import { runSearch } from "./jobs/run-search.js";
import { createLogger } from "./logging.js";
import { migrate, openDatabase } from "./storage/db.js";
import { createAuditRepo } from "./storage/repositories/audit.js";
import { createConnectionsRepo } from "./storage/repositories/connections.js";
import { createConsentsRepo } from "./storage/repositories/consents.js";
import { createCvsRepo } from "./storage/repositories/cvs.js";
import { createExportsRepo } from "./storage/repositories/exports.js";
import { createHealthRepo } from "./storage/repositories/health.js";
import { createOAuthStatesRepo } from "./storage/repositories/oauth-states.js";
import { createPortalsRepo } from "./storage/repositories/portals.js";
import { createSearchesRepo } from "./storage/repositories/searches.js";
import { createUsersRepo } from "./storage/repositories/users.js";
import { createVacanciesRepo } from "./storage/repositories/vacancies.js";
import { seedAdmin } from "./storage/seed.js";
import { registerAdminPortalsRoutes } from "./web/handlers/admin-portals.js";
import { registerAdminUsersRoutes } from "./web/handlers/admin-users.js";
import { type GoogleLogin, registerAuthRoutes } from "./web/handlers/auth.js";
import { registerConnectRoutes } from "./web/handlers/connect.js";
import { registerCvRoutes } from "./web/handlers/cv.js";
import { registerExportRoutes } from "./web/handlers/export.js";
import { registerHomeRoutes } from "./web/handlers/home.js";
import { registerPortalsRoutes } from "./web/handlers/portals.js";
import { registerSearchRoutes } from "./web/handlers/search.js";
import { createRouter } from "./web/router.js";
import { createAppServer } from "./web/server.js";
import { createSessionStore, SESSION_COOKIE } from "./web/session.js";
import { forbiddenPage } from "./web/views/forbidden.js";

const logger = createLogger();
const config = loadConfig(process.env);

const db = openDatabase(config.databasePath);
migrate(db);

const cipher = createCipher(config.dataEncryptionKey, nodeRandom);
const users = createUsersRepo(db, systemClock, uuidIds);
seedAdmin(users, config.seedAdminEmail);

const sessions = createSessionStore({
  db,
  clock: systemClock,
  random: nodeRandom,
  users,
  secureCookies: config.isProduction,
});
const states = createOAuthStatesRepo(db, systemClock, cipher);
const loginRedirect = new URL("/auth/google/callback", config.publicBaseUrl).toString();

const google: GoogleLogin = {
  authorizationUrl: (state, codeChallenge) =>
    buildAuthorizationUrl({
      clientId: config.googleClientId,
      redirectUri: loginRedirect,
      state,
      codeChallenge,
    }),
  async emailFromCode(code, verifier) {
    const idToken = await exchangeCodeForIdToken(fetchTransport, {
      code,
      verifier,
      clientId: config.googleClientId,
      clientSecret: config.googleClientSecret,
      redirectUri: loginRedirect,
    });
    if (idToken === null) return null;
    const verified = await verifyGoogleIdToken(idToken, {
      clientId: config.googleClientId,
      jwks: googleJwks,
      now: systemClock.now(),
    });
    return verified.ok ? verified.email : null;
  },
};

const router = createRouter({
  resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
  forbidden: forbiddenPage,
});
registerAuthRoutes(router, { google, states, users, sessions, random: nodeRandom });
registerHomeRoutes(router);

// Búsquedas en segundo plano (FR-016a): la cola vive en el proceso y se recupera al reiniciar.
const searches = createSearchesRepo(db, systemClock, uuidIds);
const vacancies = createVacanciesRepo(db, uuidIds);
const portals = createPortalsRepo(db);
const health = createHealthRepo(db, systemClock, uuidIds);
const portalHttp = createPoliteHttpClient({
  transport: fetchTransport,
  clock: systemClock,
  random: nodeRandom,
  minDelayMs: 500,
  maxDelayMs: 700,
  retryAfter429Ms: 3_000,
  max429Retries: 1,
  timeoutMs: 20_000,
});
// Ranking con el CV y la llave de IA de cada usuario (FR-017 a FR-017g). El sitio no tiene llaves propias.
const cvs = createCvsRepo(db, systemClock, cipher);
const consents = createConsentsRepo(db, systemClock, uuidIds);
const connections = createConnectionsRepo(db, systemClock, uuidIds, cipher);
const rankDeps: RankDeps = {
  searches,
  vacancies,
  cvs,
  consents,
  connections,
  providers: new Map<AiProvider, RankingProvider>([
    ["anthropic", createClaudeProvider()],
    ["openai", createOpenAiProvider({ http: fetchTransport, model: config.openaiRankingModel })],
    ["gemini", createGeminiProvider({ http: fetchTransport, model: config.geminiRankingModel })],
  ]),
};
const sheetsAuth = createSheetsAuth({
  http: fetchTransport,
  clientId: config.googleClientId,
  clientSecret: config.googleClientSecret,
  redirectUri: new URL("/connect/google/callback", config.publicBaseUrl).toString(),
});
// Conectar (FR-025 a FR-029): Google Sheets, Apify y llaves de IA de cada usuario.
registerConnectRoutes(router, {
  connections,
  states,
  random: nodeRandom,
  sheetsAuth,
  apify: createApifyClient(fetchTransport),
  aiProviders: rankDeps.providers,
});
const rankingFor = (userId: string) => rankingProviderFor(rankDeps, userId);
const audit = createAuditRepo(db, systemClock, uuidIds);
registerCvRoutes(router, { cvs, consents, audit });

const searchDeps = {
  searches,
  vacancies,
  health,
  adapters: new Map(
    [
      occAdapter,
      hirelineAdapter,
      michaelPageAdapter,
      computrabajoAdapter,
      linkedinAdapter,
      indeedAdapter,
    ].map((a) => [a.id, a]),
  ),
  isPortalActive: portals.isActive,
  http: portalHttp,
  clock: systemClock,
  rank: (jobId: string, signal: AbortSignal) => rankSearch(rankDeps, jobId, signal),
  apifyTokenFor: (userId: string) => connections.secretFor(userId, "apify"),
  onApifyExpired: (userId: string) => connections.markExpired(userId, "apify"),
};
const queue = createSearchQueue({
  searches,
  run: (jobId, signal) => runSearch(searchDeps, jobId, signal),
  onError: (jobId, error) => logger.error("search.failed", { jobId, error: String(error) }),
});
registerSearchRoutes(router, {
  searches,
  vacancies,
  portals,
  queue,
  clock: systemClock,
  rankingFor,
  rerank: (jobId) => rankSearch(rankDeps, jobId, new AbortController().signal),
  exportsFor: (jobId) => exportsRepo.list(jobId),
  apifyConnected: (userId) => connections.secretFor(userId, "apify") !== undefined,
  rankingPanel: (userId) => {
    const provider = connections.preferredAi(userId)?.provider ?? null;
    return {
      cv: cvs.info(userId),
      provider,
      consented: provider !== null && consents.active(userId, provider) !== undefined,
    };
  },
});
// Exportación (FR-018 a FR-021): Excel siempre; Google Sheets con la conexión del usuario (Historia 5).
const exportsRepo = createExportsRepo(db, systemClock, uuidIds);
const sheets = createSheetsClient({
  http: fetchTransport,
  clientId: config.googleClientId,
  clientSecret: config.googleClientSecret,
});
registerExportRoutes(router, {
  searches,
  vacancies,
  exports: exportsRepo,
  clock: systemClock,
  sheetsTokenFor: (userId) => connections.secretFor(userId, "google_sheets"),
  exportSheets: (refreshToken, input) => exportToSheets(sheets, { refreshToken, ...input }),
  markSheetsExpired: (userId) => connections.markExpired(userId, "google_sheets"),
});

registerPortalsRoutes(router, {
  portals,
  health,
  connections,
  unavailable: new Map(),
});
// Administrar portales (FR-030 a FR-030c).
registerAdminPortalsRoutes(router, { portals, health, audit });
// Administrar usuarios (FR-031 a FR-035).
const cancelSearches = (userId: string) => {
  for (const job of searches.listForUser(userId, new Date(0).toISOString())) {
    if (job.status === "queued" || job.status === "running") queue.cancel(job.id);
  }
};
const closeSessions = (userId: string) => sessions.destroyAllForUser(userId);
registerAdminUsersRoutes(router, {
  users,
  audit,
  closeSessions,
  cancelSearches,
  erase: (userId) =>
    eraseUser(
      {
        cancelSearches,
        closeSessions,
        sheetsToken: (id) => connections.secretFor(id, "google_sheets"),
        revokeSheets: (token) => sheetsAuth.revoke(token),
        wipe: (id, email) => users.wipe(id, email),
        random: nodeRandom,
      },
      userId,
    ),
});
queue.start();

const publicDir = fileURLToPath(new URL("../../public/", import.meta.url));
const port = Number(process.env.PORT ?? "3000");
createAppServer({ router, isProduction: config.isProduction, publicDir, logger }).listen(port, () => {
  logger.info("server.started", { port, production: config.isProduction });
});

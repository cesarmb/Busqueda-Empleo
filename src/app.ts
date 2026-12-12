// Arma el sitio completo: repositorios, cola de búsquedas y todas las rutas. `main.ts` lo arranca con los
// adaptadores reales; las pruebas lo arman con dobles para recorrer el sitio entero.
import { createClaudeProvider } from "./adapters/ai/claude.js";
import { createGeminiProvider } from "./adapters/ai/gemini.js";
import { createOpenAiProvider } from "./adapters/ai/openai.js";
import { createOpenRouterProvider } from "./adapters/ai/openrouter.js";
import { createApifyClient } from "./adapters/apify.js";
import { createApifyLinkedInReader } from "./adapters/apify-linkedin.js";
import { createCipher } from "./adapters/crypto.js";
import {
  buildAuthorizationUrl,
  exchangeCodeForIdToken,
  googleJwks,
  verifyGoogleIdToken,
} from "./adapters/google/oidc.js";
import { createSheetsClient } from "./adapters/google/sheets.js";
import { createSheetsAuth } from "./adapters/google/sheets-auth.js";
import { computrabajoAdapter } from "./adapters/portals/computrabajo.js";
import { googleJobsAdapter } from "./adapters/portals/google-jobs.js";
import { hirelineAdapter } from "./adapters/portals/hireline.js";
import { indeedAdapter } from "./adapters/portals/indeed.js";
import { linkedinAdapter } from "./adapters/portals/linkedin.js";
import { michaelPageAdapter } from "./adapters/portals/michael-page.js";
import { occAdapter } from "./adapters/portals/occ.js";
import type { PortalAdapter } from "./adapters/portals/types.js";
import { createPubloraService } from "./adapters/publora.js";
import type { Config } from "./config.js";
import { eraseUser } from "./domain/erase-user.js";
import type { Clock, HttpClient, IdGenerator, RandomSource } from "./domain/ports.js";
import type { AiProvider, ProviderErrorDetail, RankingProvider } from "./domain/ranking-provider.js";
import type { StudioWriter } from "./domain/studio/writer-port.js";
import { exportToSheets } from "./export/sheets-export.js";
import { type ConfirmResult, confirmPublications } from "./jobs/confirm-publications.js";
import { createSearchQueue, type SearchQueue } from "./jobs/queue.js";
import { type RankDeps, rankingProviderFor, rankSearch } from "./jobs/rank-search.js";
import { type PurgeResult, purgeExpired } from "./jobs/retention.js";
import { runSearch } from "./jobs/run-search.js";
import type { Logger } from "./logging.js";
import type { Database } from "./storage/db.js";
import { createAuditRepo } from "./storage/repositories/audit.js";
import { createConnectionsRepo } from "./storage/repositories/connections.js";
import { createConsentsRepo } from "./storage/repositories/consents.js";
import { createCvsRepo } from "./storage/repositories/cvs.js";
import { createExportsRepo } from "./storage/repositories/exports.js";
import { createHealthRepo } from "./storage/repositories/health.js";
import { createOAuthStatesRepo } from "./storage/repositories/oauth-states.js";
import { createPortalsRepo } from "./storage/repositories/portals.js";
import { createSearchesRepo } from "./storage/repositories/searches.js";
import { createStudioDraftsRepo } from "./storage/repositories/studio-drafts.js";
import { createStudioEngagersRepo } from "./storage/repositories/studio-engagers.js";
import { createStudioInteractionsRepo } from "./storage/repositories/studio-interactions.js";
import { createStudioMetricsRepo } from "./storage/repositories/studio-metrics.js";
import { createStudioProfilesRepo } from "./storage/repositories/studio-profiles.js";
import { createStudioReceivedRepo } from "./storage/repositories/studio-received.js";
import { createStudioSchedulesRepo } from "./storage/repositories/studio-schedules.js";
import { createStudioSettingsRepo } from "./storage/repositories/studio-settings.js";
import { createStudioStoriesRepo } from "./storage/repositories/studio-stories.js";
import { createStudioVoicesRepo } from "./storage/repositories/studio-voices.js";
import { createStudioWeeksRepo } from "./storage/repositories/studio-weeks.js";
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
import { registerLinkedinRoutes } from "./web/handlers/linkedin.js";
import { registerPortalsRoutes } from "./web/handlers/portals.js";
import { registerSearchRoutes } from "./web/handlers/search.js";
import { createRouter, type Router } from "./web/router.js";
import { createSessionStore, SESSION_COOKIE } from "./web/session.js";
import { forbiddenPage } from "./web/views/forbidden.js";

export interface AppDeps {
  readonly config: Config;
  readonly db: Database;
  readonly clock: Clock;
  readonly random: RandomSource;
  readonly ids: IdGenerator;
  readonly logger: Logger;
  /** APIs externas: Google, proveedores de IA y Apify. */
  readonly http: HttpClient;
  /** Consultas a los portales (cliente cortés con pausas). */
  readonly portalHttp: HttpClient;
  /** Inicio de sesión con Google; por omisión, el OIDC real. */
  readonly google?: GoogleLogin;
  /** Proveedores de IA para el ranking y el estudio; por omisión, Claude, ChatGPT, Gemini y OpenRouter. */
  readonly aiProviders?: ReadonlyMap<AiProvider, RankingProvider>;
  /** Adaptadores de portales; por omisión, los seis del catálogo. */
  readonly portalAdapters?: readonly PortalAdapter[];
  /** Solo para pruebas: el tope de una calificación del perfil (006). */
  readonly profileAiTimeoutMs?: number;
}

export interface App {
  readonly router: Router;
  readonly queue: SearchQueue;
  /** Purga diaria (data-model.md, Retención). */
  purge(): PurgeResult;
  /** Revisión de los posts programados (003, research R3). */
  confirmPublications(): Promise<ConfirmResult>;
}

const PORTAL_ADAPTERS: readonly PortalAdapter[] = [
  occAdapter,
  hirelineAdapter,
  michaelPageAdapter,
  computrabajoAdapter,
  linkedinAdapter,
  indeedAdapter,
  googleJobsAdapter,
];

function googleLogin(config: Config, http: HttpClient, clock: Clock): GoogleLogin {
  const redirectUri = new URL("/auth/google/callback", config.publicBaseUrl).toString();
  return {
    authorizationUrl: (state, codeChallenge) =>
      buildAuthorizationUrl({ clientId: config.googleClientId, redirectUri, state, codeChallenge }),
    async emailFromCode(code, verifier) {
      const idToken = await exchangeCodeForIdToken(http, {
        code,
        verifier,
        clientId: config.googleClientId,
        clientSecret: config.googleClientSecret,
        redirectUri,
      });
      if (idToken === null) return null;
      const verified = await verifyGoogleIdToken(idToken, {
        clientId: config.googleClientId,
        jwks: googleJwks,
        now: clock.now(),
      });
      return verified.ok ? verified.email : null;
    },
  };
}

export function createApp(deps: AppDeps): App {
  const { config, db, clock, random, ids, logger, http } = deps;
  const cipher = createCipher(config.dataEncryptionKey, random);

  // Acceso (Historia 2).
  const users = createUsersRepo(db, clock, ids);
  seedAdmin(users, config.seedAdminEmail);
  const sessions = createSessionStore({ db, clock, random, users, secureCookies: config.isProduction });
  const states = createOAuthStatesRepo(db, clock, cipher);
  const router = createRouter({
    resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
    forbidden: forbiddenPage,
  });
  registerAuthRoutes(router, {
    google: deps.google ?? googleLogin(config, http, clock),
    states,
    users,
    sessions,
    random,
  });
  registerHomeRoutes(router);

  const searches = createSearchesRepo(db, clock, ids);
  const vacancies = createVacanciesRepo(db, ids);
  const portals = createPortalsRepo(db);
  const health = createHealthRepo(db, clock, ids);
  const audit = createAuditRepo(db, clock, ids);
  const exportsRepo = createExportsRepo(db, clock, ids);

  // Ranking con el CV y la llave de IA de cada usuario (FR-017 a FR-017g). El sitio no tiene llaves propias.
  const cvs = createCvsRepo(db, clock, cipher);
  const consents = createConsentsRepo(db, clock, ids);
  const connections = createConnectionsRepo(db, clock, ids, cipher);
  // El detalle técnico de cada error de un proveedor de IA queda en el registro, nunca la llave.
  const reportProviderError = (detail: ProviderErrorDetail) =>
    logger.warn("ranking.provider_error", { ...detail });
  // 004: OpenRouter, con el modelo que elige cada persona. La misma instancia valida en Conectar y rankea, y comparte
  // en memoria las listas de servidores privados.
  const openRouter = createOpenRouterProvider({
    http,
    clock,
    siteUrl: config.publicBaseUrl.toString(),
    report: reportProviderError,
  });
  const rankDeps: RankDeps = {
    clock,
    searches,
    vacancies,
    cvs,
    consents,
    connections,
    providers:
      deps.aiProviders ??
      new Map<AiProvider, RankingProvider>([
        ["anthropic", createClaudeProvider(undefined, reportProviderError)],
        [
          "openai",
          createOpenAiProvider({ http, model: config.openaiRankingModel, report: reportProviderError }),
        ],
        [
          "gemini",
          createGeminiProvider({ http, model: config.geminiRankingModel, report: reportProviderError }),
        ],
        ["openrouter", openRouter],
      ]),
  };
  registerCvRoutes(router, { cvs, consents, audit });

  // Conectar (FR-025 a FR-029): Google Sheets, Apify y llaves de IA de cada usuario.
  const sheetsAuth = createSheetsAuth({
    http,
    clientId: config.googleClientId,
    clientSecret: config.googleClientSecret,
    redirectUri: new URL("/connect/google/callback", config.publicBaseUrl).toString(),
  });
  // Publicar en LinkedIn (003): Publora con la llave de cada persona y Apify para leer.
  const publishing = createPubloraService({
    http,
    report: (detail) => logger.warn("publora.error", { ...detail }),
  });
  const reader = createApifyLinkedInReader(createApifyClient(http, clock));
  const studioSettings = createStudioSettingsRepo(db, clock, cipher);
  const studioSchedules = createStudioSchedulesRepo(db, clock, ids);
  const studioDrafts = createStudioDraftsRepo(db, clock, ids, cipher);

  registerConnectRoutes(router, {
    publishing,
    settings: studioSettings,
    connections,
    states,
    random,
    sheetsAuth,
    apify: createApifyClient(http, clock),
    aiProviders: rankDeps.providers,
    // 004: validar la llave y el modelo de OpenRouter no cuesta.
    modelCatalog: openRouter,
  });

  // Búsquedas en segundo plano (FR-016a): la cola vive en el proceso y se recupera al reiniciar.
  const searchDeps = {
    searches,
    vacancies,
    health,
    adapters: new Map((deps.portalAdapters ?? PORTAL_ADAPTERS).map((a) => [a.id, a])),
    isPortalActive: portals.isActive,
    http: deps.portalHttp,
    clock,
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
    clock,
    rankingFor: (userId) => rankingProviderFor(rankDeps, userId),
    rerank: (jobId, options) => rankSearch(rankDeps, jobId, new AbortController().signal, options),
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

  // Exportación (FR-018 a FR-021): Excel siempre; Google Sheets con la conexión del usuario.
  const sheets = createSheetsClient({
    http,
    clientId: config.googleClientId,
    clientSecret: config.googleClientSecret,
  });
  registerExportRoutes(router, {
    searches,
    vacancies,
    exports: exportsRepo,
    clock,
    sheetsTokenFor: (userId) => connections.secretFor(userId, "google_sheets"),
    exportSheets: (refreshToken, input) => exportToSheets(sheets, { refreshToken, ...input }),
    markSheetsExpired: (userId) => connections.markExpired(userId, "google_sheets"),
  });

  registerPortalsRoutes(router, { portals, health, connections, unavailable: new Map() });

  // Estudio de LinkedIn (002). Voz, historias, planes y borradores van cifrados (FR-027).
  registerLinkedinRoutes(router, {
    clock,
    connections,
    consents,
    audit,
    weeks: createStudioWeeksRepo(db, clock, ids, cipher),
    drafts: studioDrafts,
    publishing,
    reader,
    settings: studioSettings,
    schedules: studioSchedules,
    interactions: createStudioInteractionsRepo(db, clock, ids, cipher),
    received: createStudioReceivedRepo(db, clock, ids, cipher),
    metrics: createStudioMetricsRepo(db, clock, ids),
    engagers: createStudioEngagersRepo(db, clock, ids, cipher),
    newKey: () => ids.next(),
    voices: createStudioVoicesRepo(db, clock, cipher),
    stories: createStudioStoriesRepo(db, clock, ids, cipher),
    profiles: createStudioProfilesRepo(db, clock, cipher),
    logger,
    ...(deps.profileAiTimeoutMs === undefined ? {} : { profileAiTimeoutMs: deps.profileAiTimeoutMs }),
    // Los mismos adaptadores del ranking también escriben borradores (contracts/studio-writer.md).
    writers: new Map(
      [...rankDeps.providers].filter(
        (entry): entry is [AiProvider, RankingProvider & StudioWriter] => "draftPost" in entry[1],
      ),
    ),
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
          random,
        },
        userId,
      ),
  });

  return {
    router,
    queue,
    purge: () => purgeExpired(db, clock.now()),
    confirmPublications: () =>
      confirmPublications({
        clock,
        schedules: studioSchedules,
        drafts: studioDrafts,
        connections,
        publishing,
      }),
  };
}

// Orquestador de una búsqueda (FR-011, FR-015, FR-016, FR-016f): consulta los portales en paralelo, filtra,
// clasifica el inglés, fusiona duplicados y guarda conforme llegan los resultados.
import type { PortalAdapter, PortalError, RawVacancy } from "../adapters/portals/types.js";
import { mexicoToday, withinWindow } from "../domain/dates.js";
import { dedupeKey } from "../domain/dedupe.js";
import { classifyEnglish } from "../domain/english-level.js";
import { matchesGeography, type SearchFilters } from "../domain/filters.js";
import type { Clock, HttpClient } from "../domain/ports.js";
import { meetsSalaryFloor } from "../domain/salary.js";
import { finalStatus, type SearchStatus } from "../domain/search-job.js";
import type { PortalId, Vacancy } from "../domain/vacancy.js";
import type { HealthRepo } from "../storage/repositories/health.js";
import type { PortalProgress, SearchesRepo, SearchJob } from "../storage/repositories/searches.js";
import type { VacanciesRepo } from "../storage/repositories/vacancies.js";

/** FR-016f: ningún portal ocupa más de 150 s de una búsqueda. */
export const PORTAL_TIMEOUT_MS = 150_000;

export interface RunSearchDeps {
  readonly searches: SearchesRepo;
  readonly vacancies: VacanciesRepo;
  readonly health: HealthRepo;
  readonly adapters: ReadonlyMap<PortalId, PortalAdapter>;
  readonly isPortalActive: (id: PortalId) => boolean;
  readonly http: HttpClient;
  readonly clock: Clock;
  /** Calcula el ranking al terminar los portales, si la búsqueda lo pidió (FR-017). */
  readonly rank?: (jobId: string, signal: AbortSignal) => Promise<unknown>;
  /** Token de Apify del dueño de la búsqueda, para OCC, LinkedIn e Indeed (FR-027). */
  readonly apifyTokenFor?: (userId: string) => string | undefined;
  /** Apify rechazó el token: la conexión queda vencida para pedir reconectar. */
  readonly onApifyExpired?: (userId: string) => void;
}

const ERROR_MESSAGES: Readonly<Record<Exclude<PortalError["kind"], "unknown">, string>> = {
  blocked: "El portal bloqueó la consulta (verificación anti-bots o acceso denegado)",
  rate_limited: "El portal limitó las consultas; intenta más tarde",
  changed: "El portal cambió la estructura de su página",
  connection: "Falta la conexión que requiere este portal; conéctala en Conectar",
  expired: "Apify rechazó tu token; vuelve a conectarlo en Conectar",
  quota:
    "Tu cuenta de Apify llegó a su límite del mes; las búsquedas con Apify vuelven cuando se reinicie tu ciclo (o con un plan de pago)",
  timeout: "El portal no respondió a tiempo",
};

const TIMEOUT_MESSAGE = "Tiempo agotado: el portal pasó de 150 s";

function describeError(error: PortalError): string {
  return error.kind === "unknown" ? error.message : ERROR_MESSAGES[error.kind];
}

function accept(
  found: readonly RawVacancy[],
  topic: string,
  portal: PortalId,
  filters: SearchFilters,
  today: string,
) {
  const kept: Vacancy[] = [];
  for (const raw of found) {
    const vacancy: Vacancy = {
      title: raw.title,
      company: raw.company,
      link: raw.link,
      modality: raw.modality,
      location: raw.location,
      salary: raw.salary,
      publishedOn: raw.publishedOn,
      publishedApprox: raw.publishedApprox,
      topic,
      english: classifyEnglish(raw.description),
      portals: [portal],
      applicants: raw.applicants,
      description: raw.description,
      // 005: la bolsa de origen y el enlace de respaldo de Google Empleos no se pierden al guardar.
      via: raw.via ?? null,
      fallbackLink: raw.fallbackLink ?? null,
    };
    if (
      matchesGeography(vacancy, filters) &&
      withinWindow(
        { publishedOn: vacancy.publishedOn, approx: vacancy.publishedApprox },
        today,
        filters.windowDays,
      ) &&
      meetsSalaryFloor(vacancy.salary, filters.salaryFloor)
    ) {
      kept.push(vacancy);
    }
  }
  return kept;
}

/** Ejecuta la búsqueda `jobId` y devuelve su estado final. */
export async function runSearch(
  deps: RunSearchDeps,
  jobId: string,
  signal: AbortSignal,
): Promise<SearchStatus> {
  const job = deps.searches.get(jobId);
  if (job === undefined) throw new Error(`No existe la búsqueda ${jobId}`);

  const portals = job.portals.filter((id) => deps.adapters.has(id) && deps.isPortalActive(id));
  let progress: PortalProgress[] = portals.map((id) => ({ id, state: "pending", count: 0 }));
  const update = (id: PortalId, patch: Partial<PortalProgress>): void => {
    progress = progress.map((p) => (p.id === id ? { ...p, ...patch } : p));
    deps.searches.setProgress(job.id, progress);
  };

  deps.searches.setStatus(job.id, "running");
  deps.searches.setProgress(job.id, progress);
  const today = mexicoToday(deps.clock.now());

  const results = await Promise.all(portals.map((id) => runPortal(deps, job, id, today, signal, update)));

  if (signal.aborted) {
    deps.searches.setStatus(job.id, "cancelled");
    return "cancelled";
  }
  const status = finalStatus(results.map((ok) => ({ ok })));
  deps.searches.setStatus(job.id, status);
  if (job.withRanking) {
    if (status !== "failed" && deps.rank !== undefined) await deps.rank(job.id, signal);
    else deps.searches.setRanking(job.id, "none", null, null);
  }
  return status;
}

async function runPortal(
  deps: RunSearchDeps,
  job: SearchJob,
  id: PortalId,
  today: string,
  signal: AbortSignal,
  update: (id: PortalId, patch: Partial<PortalProgress>) => void,
): Promise<boolean> {
  const adapter = deps.adapters.get(id);
  if (adapter === undefined) return false;
  const stop = new AbortController();
  const portalSignal = AbortSignal.any([signal, stop.signal]);
  // Vacantes únicas que aportó este portal (las repetidas entre temas cuentan una vez).
  const seen = new Set<string>();
  let count = 0;
  const apifyToken = deps.apifyTokenFor?.(job.userId);
  // La falta o caducidad de la conexión es del usuario, no del portal: no cuenta en su salud (FR-030a).
  let userSideFailure = false;
  update(id, { state: "running" });

  const work = (async (): Promise<string | null> => {
    for (const topic of job.filters.topics) {
      if (portalSignal.aborted) return null;
      const outcome = await adapter.search(
        {
          topic,
          windowDays: job.filters.windowDays,
          modalities: job.filters.modalities,
          location: job.filters.location,
        },
        {
          http: deps.http,
          clock: deps.clock,
          signal: portalSignal,
          onProgress: (found) => update(id, { count: count + found }),
          ...(apifyToken === undefined ? {} : { connection: { apifyToken } }),
        },
      );
      const kept = accept(outcome.ok ? outcome.vacancies : outcome.partial, topic, id, job.filters, today);
      deps.vacancies.merge(job.id, kept);
      for (const v of kept) seen.add(dedupeKey(v.company, v.title));
      count = seen.size;
      update(id, { count });
      if (!outcome.ok) {
        if (outcome.error.kind === "expired") deps.onApifyExpired?.(job.userId);
        userSideFailure = ["connection", "expired", "quota"].includes(outcome.error.kind);
        return describeError(outcome.error);
      }
    }
    return null;
  })().catch(() => "Error inesperado al consultar el portal");

  const timer = new AbortController();
  const timeout = deps.clock.sleep(PORTAL_TIMEOUT_MS, timer.signal).then(
    () => TIMEOUT_MESSAGE,
    () => new Promise<never>(() => {}),
  );
  const error = await Promise.race([work, timeout]);
  timer.abort();
  if (error === TIMEOUT_MESSAGE) stop.abort();

  const finishedAt = deps.clock.now().toISOString();
  if (signal.aborted) {
    update(id, { state: "failed", count, error: "Búsqueda cancelada", finishedAt });
    return false;
  }
  if (error === null) {
    update(id, { state: "ok", count, finishedAt });
    deps.health.record(id, true, null);
    return true;
  }
  update(id, { state: "failed", count, error, finishedAt });
  if (!userSideFailure) deps.health.record(id, false, error);
  return false;
}

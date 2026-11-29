// Ranking de una búsqueda contra el CV con el proveedor de IA del usuario (FR-017 a FR-017f, FR-029).

import { mexicoToday } from "../domain/dates.js";
import type { Clock } from "../domain/ports.js";
import {
  assignRanks,
  BATCH_SIZE,
  buildRankingInstructions,
  type RankableVacancy,
  type Ranking,
  toBatches,
} from "../domain/ranking.js";
import {
  type AiProvider,
  type RankingOutcome,
  type RankingProvider,
  rankingErrorMessage,
} from "../domain/ranking-provider.js";
import { aiTool, type ConnectionsRepo } from "../storage/repositories/connections.js";
import type { ConsentsRepo } from "../storage/repositories/consents.js";
import type { CvsRepo } from "../storage/repositories/cvs.js";
import type { RankingStatus, SearchesRepo } from "../storage/repositories/searches.js";
import type { VacanciesRepo } from "../storage/repositories/vacancies.js";

/**
 * Si el proveedor responde pero deja fuera vacantes del lote (le pasó a Claude con lotes de 50 descripciones),
 * se conservan las que llegaron y se piden otra vez solo las faltantes, hasta este número de veces.
 */
const MISSING_RETRIES = 2;

/**
 * Esperas antes de reintentar un lote cuando el proveedor no responde o está saturado (503, límite de
 * velocidad momentáneo, red): visto con Gemini en uso real. Los errores que esperar no arregla (llave,
 * saldo, modelo retirado, rechazo) no se reintentan.
 */
const BUSY_RETRY_DELAYS_MS: readonly number[] = [5_000, 15_000];

/**
 * Tiempo máximo de una llamada al proveedor. Sin él, una petición que el proveedor deja abierta (visto con
 * Gemini saturado) espera minutos y el ranking sigue "en proceso". Al vencer, cuenta como "no disponible".
 * Gemini tarda más de 2 minutos en un lote de 50 (visto en Fly.io), y Node no espera más de 5 minutos a
 * que empiece la respuesta: por eso 4 min 40 s.
 */
export const CALL_TIMEOUT_MS = 280_000;

export interface RankDeps {
  readonly searches: SearchesRepo;
  readonly vacancies: VacanciesRepo;
  readonly cvs: CvsRepo;
  readonly consents: ConsentsRepo;
  readonly connections: ConnectionsRepo;
  readonly providers: ReadonlyMap<AiProvider, RankingProvider>;
  readonly clock: Clock;
  /** Solo para pruebas: tiempo máximo de cada llamada al proveedor. */
  readonly callTimeoutMs?: number;
}

/**
 * Proveedor con el que se puede rankear: CV vigente, proveedor preferido conectado y consentimiento vigente
 * para ese proveedor (FR-017d, FR-017d1). null si falta algo; entonces no se envía nada.
 */
export function rankingProviderFor(deps: RankDeps, userId: string): AiProvider | null {
  const preferred = deps.connections.preferredAi(userId);
  if (preferred === undefined || !deps.providers.has(preferred.provider)) return null;
  if (deps.cvs.info(userId) === undefined) return null;
  if (deps.consents.active(userId, preferred.provider) === undefined) return null;
  return preferred.provider;
}

export interface RankOptions {
  /**
   * Reanudar un ranking fallido con el mismo proveedor: conserva los puntajes ya guardados y solo pide las
   * vacantes que faltan. Sin esto se recalcula todo (no se mezclan puntajes de modelos distintos).
   */
  readonly resume?: boolean;
}

export async function rankSearch(
  deps: RankDeps,
  jobId: string,
  signal: AbortSignal,
  options: RankOptions = {},
): Promise<RankingStatus> {
  const job = deps.searches.get(jobId);
  if (job === undefined) throw new Error(`No existe la búsqueda ${jobId}`);

  // Las condiciones se revisan otra vez al calcular: el consentimiento pudo retirarse mientras tanto.
  const providerId = rankingProviderFor(deps, job.userId);
  const key = deps.connections.preferredAi(job.userId);
  const cv = deps.cvs.get(job.userId);
  const provider = providerId === null ? undefined : deps.providers.get(providerId);
  if (providerId === null || provider === undefined || key === undefined || cv === undefined) {
    deps.searches.setRanking(job.id, "none", null, null);
    return "none";
  }
  deps.searches.setRanking(job.id, "pending", providerId, null);

  if (options.resume !== true) deps.vacancies.clearRanking(job.id);
  const stored = deps.vacancies.all(job.id);
  // Lo que ya tiene puntaje (de un intento anterior con este proveedor) no se vuelve a pedir.
  const rankings: Ranking[] = stored.flatMap((v) =>
    v.score === null || v.scoreSource === null
      ? []
      : [{ vacancyId: v.id, score: v.score, why: v.why ?? "", source: v.scoreSource }],
  );
  const rankable: RankableVacancy[] = stored
    .filter((v) => v.score === null)
    .map((v) => ({
      id: v.id,
      title: v.title,
      company: v.company,
      modality: v.modality,
      location: v.location,
      salary: v.salary,
      publishedOn: v.publishedOn,
      english: v.english,
      applicants: v.applicants,
      description: v.description,
    }));

  const timeoutMs = deps.callTimeoutMs ?? CALL_TIMEOUT_MS;
  const askOnce = async (batch: readonly RankableVacancy[]): Promise<RankingOutcome> => {
    const call = new AbortController();
    const cancel = () => call.abort();
    signal.addEventListener("abort", cancel, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    // La carrera corta la espera aunque el proveedor no respete la señal; la señal cancela la petición.
    const timedOut = new Promise<RankingOutcome>((resolve) => {
      timer = setTimeout(() => {
        call.abort();
        resolve({ ok: false, error: "unavailable" });
      }, timeoutMs);
    });
    try {
      return await Promise.race([
        provider.rank(
          key.apiKey,
          {
            cvPdf: cv.data,
            instructions: buildRankingInstructions(batch, job.filters.salaryFloor),
            vacancies: batch,
          },
          call.signal,
        ),
        timedOut,
      ]);
    } catch {
      return { ok: false, error: "unavailable" };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
  };
  const ask = async (batch: readonly RankableVacancy[]): Promise<RankingOutcome> => {
    let outcome = await askOnce(batch);
    for (const delay of BUSY_RETRY_DELAYS_MS) {
      if (outcome.ok || outcome.error !== "unavailable" || signal.aborted) break;
      try {
        await deps.clock.sleep(delay, signal);
      } catch {
        break;
      }
      outcome = await askOnce(batch);
    }
    return outcome;
  };

  // Cada respuesta se guarda en cuanto llega: si después falla otro lote, el avance no se pierde.
  const keep = (received: readonly Ranking[]): void => {
    rankings.push(...received);
    deps.vacancies.saveScores(job.id, received);
  };
  for (const batch of toBatches(rankable, BATCH_SIZE)) {
    let pending: readonly RankableVacancy[] = batch;
    for (let attempt = 0; pending.length > 0; attempt += 1) {
      const outcome = await ask(pending);
      if (outcome.ok) {
        keep(outcome.rankings);
        break;
      }
      const partial = outcome.partial ?? [];
      if (outcome.error !== "invalid_output" || partial.length === 0 || attempt >= MISSING_RETRIES) {
        keep(partial);
        if (outcome.error === "invalid_key") deps.connections.markExpired(job.userId, aiTool(providerId));
        const progress =
          rankings.length === 0
            ? ""
            : ` Se guardó el avance: ${rankings.length} de ${stored.length} vacantes ya tienen puntaje; «Recalcular ranking» pide solo las que faltan.`;
        deps.searches.setRanking(
          job.id,
          "failed",
          providerId,
          `${rankingErrorMessage(providerId, outcome.error)}${progress}`,
        );
        return "failed";
      }
      keep(partial);
      const done = new Set(partial.map((r) => r.vacancyId));
      pending = pending.filter((v) => !done.has(v.id));
    }
  }

  const dates = new Map(stored.map((v) => [v.id, v]));
  const ranks = assignRanks(rankings, dates, mexicoToday(deps.clock.now()));
  deps.vacancies.saveRanking(
    job.id,
    rankings.map((r) => ({ ...r, rank: ranks.get(r.vacancyId) ?? rankings.length })),
  );
  deps.searches.setRanking(job.id, "done", providerId, null);
  return "done";
}

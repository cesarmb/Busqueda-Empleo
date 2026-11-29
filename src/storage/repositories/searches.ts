import type { SearchFilters } from "../../domain/filters.js";
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { SearchStatus } from "../../domain/search-job.js";
import type { PortalId } from "../../domain/vacancy.js";
import type { Database } from "../db.js";

export type PortalState = "pending" | "running" | "ok" | "failed";

export interface PortalProgress {
  readonly id: PortalId;
  readonly state: PortalState;
  readonly count: number;
  readonly error?: string;
  /** Cuándo terminó el portal (ISO), para la consola de avance. */
  readonly finishedAt?: string;
}

export type RankingStatus = "none" | "pending" | "done" | "failed";

export interface SearchJob {
  readonly id: string;
  readonly userId: string;
  readonly filters: SearchFilters;
  readonly portals: readonly PortalId[];
  readonly status: SearchStatus;
  readonly progress: readonly PortalProgress[];
  readonly withRanking: boolean;
  readonly rankingProvider: string | null;
  readonly rankingStatus: RankingStatus;
  readonly rankingError: string | null;
  /** Cuándo empezó el último cálculo del ranking (ISO); null si nunca se calculó. */
  readonly rankingStartedAt: string | null;
  readonly createdAt: string;
  readonly finishedAt: string | null;
}

export interface SearchesRepo {
  create(input: {
    readonly userId: string;
    readonly filters: SearchFilters;
    readonly portals: readonly PortalId[];
    readonly withRanking: boolean;
    /** Proveedor con el que se calculará el ranking, si `withRanking`. */
    readonly rankingProvider?: string | null;
  }): SearchJob;
  get(id: string): SearchJob | undefined;
  /** Solo si pertenece al usuario (FR-016e). */
  getForUser(id: string, userId: string): SearchJob | undefined;
  listForUser(userId: string, sinceIso: string): SearchJob[];
  listByStatus(status: SearchStatus): SearchJob[];
  countActive(userId: string): number;
  setStatus(id: string, status: SearchStatus): void;
  setProgress(id: string, progress: readonly PortalProgress[]): void;
  setRanking(id: string, status: RankingStatus, provider: string | null, error: string | null): void;
  /** Rankings que quedaron "pending" en búsquedas ya terminadas (el servidor se detuvo a medio cálculo). */
  failInterruptedRankings(error: string): number;
}

type Row = Record<string, unknown>;

const COLUMNS =
  "id, user_id, filters, portals, status, progress, with_ranking, ranking_provider, ranking_status, ranking_error, ranking_started_at, created_at, finished_at";

const TERMINAL: readonly SearchStatus[] = ["done", "done_with_failures", "cancelled", "failed"];

function toJob(r: Row): SearchJob {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    filters: JSON.parse(String(r.filters)) as SearchFilters,
    portals: JSON.parse(String(r.portals)) as PortalId[],
    status: String(r.status) as SearchStatus,
    progress: JSON.parse(String(r.progress)) as PortalProgress[],
    withRanking: Number(r.with_ranking) === 1,
    rankingProvider: r.ranking_provider === null ? null : String(r.ranking_provider),
    rankingStatus: String(r.ranking_status) as RankingStatus,
    rankingError: r.ranking_error === null ? null : String(r.ranking_error),
    rankingStartedAt: r.ranking_started_at === null ? null : String(r.ranking_started_at),
    createdAt: String(r.created_at),
    finishedAt: r.finished_at === null ? null : String(r.finished_at),
  };
}

export function createSearchesRepo(db: Database, clock: Clock, ids: IdGenerator): SearchesRepo {
  const insert = db.prepare(
    `INSERT INTO search_jobs (${COLUMNS}) VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, NULL, NULL, ?, NULL)`,
  );
  const byId = db.prepare(`SELECT ${COLUMNS} FROM search_jobs WHERE id = ?`);
  const byIdForUser = db.prepare(`SELECT ${COLUMNS} FROM search_jobs WHERE id = ? AND user_id = ?`);
  const forUser = db.prepare(
    `SELECT ${COLUMNS} FROM search_jobs WHERE user_id = ? AND created_at >= ? ORDER BY created_at DESC, rowid DESC`,
  );
  const byStatus = db.prepare(
    `SELECT ${COLUMNS} FROM search_jobs WHERE status = ? ORDER BY created_at, rowid`,
  );
  const active = db.prepare(
    "SELECT COUNT(*) AS n FROM search_jobs WHERE user_id = ? AND status IN ('queued', 'running')",
  );
  const updateStatus = db.prepare("UPDATE search_jobs SET status = ?, finished_at = ? WHERE id = ?");
  const updateProgress = db.prepare("UPDATE search_jobs SET progress = ? WHERE id = ?");
  const updateRanking = db.prepare(
    "UPDATE search_jobs SET ranking_status = ?, ranking_provider = ?, ranking_error = ?, " +
      "ranking_started_at = COALESCE(?, ranking_started_at) WHERE id = ?",
  );
  const failInterrupted = db.prepare(
    "UPDATE search_jobs SET ranking_status = 'failed', ranking_error = ? " +
      "WHERE ranking_status = 'pending' AND status NOT IN ('queued', 'running')",
  );

  const get = (id: string): SearchJob | undefined => {
    const r = byId.get(id);
    return r === undefined ? undefined : toJob(r);
  };

  return {
    create(input) {
      const id = ids.next();
      const progress: PortalProgress[] = input.portals.map((p) => ({ id: p, state: "pending", count: 0 }));
      insert.run(
        id,
        input.userId,
        JSON.stringify(input.filters),
        JSON.stringify(input.portals),
        JSON.stringify(progress),
        input.withRanking ? 1 : 0,
        input.withRanking ? (input.rankingProvider ?? null) : null,
        input.withRanking ? "pending" : "none",
        clock.now().toISOString(),
      );
      const job = get(id);
      if (job === undefined) throw new Error("No se pudo crear la búsqueda");
      return job;
    },
    get,
    getForUser(id, userId) {
      const r = byIdForUser.get(id, userId);
      return r === undefined ? undefined : toJob(r);
    },
    listForUser(userId, sinceIso) {
      return forUser.all(userId, sinceIso).map(toJob);
    },
    listByStatus(status) {
      return byStatus.all(status).map(toJob);
    },
    countActive(userId) {
      return Number(active.get(userId)?.n ?? 0);
    },
    setStatus(id, status) {
      updateStatus.run(status, TERMINAL.includes(status) ? clock.now().toISOString() : null, id);
    },
    setProgress(id, progress) {
      updateProgress.run(JSON.stringify(progress), id);
    },
    setRanking(id, status, provider, error) {
      // Cada vez que empieza a calcularse se anota la hora; al terminar o fallar se conserva.
      updateRanking.run(status, provider, error, status === "pending" ? clock.now().toISOString() : null, id);
    },
    failInterruptedRankings(error) {
      return Number(failInterrupted.run(error).changes);
    },
  };
}

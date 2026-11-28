// Cola de búsquedas en segundo plano (FR-016a, FR-016d): vive en el proceso, no depende de la sesión del
// usuario y se recupera al reiniciar a partir del estado guardado en la base.
import { MAX_ACTIVE_PER_USER, type SearchStatus } from "../domain/search-job.js";
import type { SearchesRepo, SearchJob } from "../storage/repositories/searches.js";

/** Búsquedas simultáneas en todo el sitio. */
export const MAX_RUNNING = 4;

export interface SearchQueue {
  /** Reanuda las que quedaron `running` por un reinicio y toma las `queued`. */
  start(): void;
  /** Revisa si hay lugar para más búsquedas. */
  kick(): void;
  /** Cancela una búsqueda en espera o en curso; false si ya había terminado o no existe. */
  cancel(jobId: string): boolean;
  /** Termina cuando no queda ninguna búsqueda corriendo. */
  idle(): Promise<void>;
}

export function createSearchQueue(deps: {
  readonly searches: SearchesRepo;
  readonly run: (jobId: string, signal: AbortSignal) => Promise<SearchStatus>;
  readonly onError?: (jobId: string, error: unknown) => void;
}): SearchQueue {
  const running = new Map<
    string,
    { readonly userId: string; readonly controller: AbortController; done: Promise<void> }
  >();

  function launch(job: SearchJob): void {
    const controller = new AbortController();
    const entry = { userId: job.userId, controller, done: Promise.resolve() };
    running.set(job.id, entry);
    entry.done = deps
      .run(job.id, controller.signal)
      .then(
        () => undefined,
        (error: unknown) => {
          deps.onError?.(job.id, error);
          deps.searches.setStatus(job.id, "failed");
        },
      )
      .finally(() => {
        running.delete(job.id);
        kick();
      });
  }

  function hasRoomFor(userId: string): boolean {
    if (running.size >= MAX_RUNNING) return false;
    return [...running.values()].filter((r) => r.userId === userId).length < MAX_ACTIVE_PER_USER;
  }

  function kick(): void {
    for (const job of deps.searches.listByStatus("queued")) {
      if (running.size >= MAX_RUNNING) return;
      if (!running.has(job.id) && hasRoomFor(job.userId)) launch(job);
    }
  }

  return {
    start() {
      // Un recálculo corre fuera de la cola: si el servidor se detuvo a medias, no hay nada que lo reanude.
      deps.searches.failInterruptedRankings(
        "Se interrumpió el cálculo del ranking. Presiona «Recalcular ranking» para intentarlo de nuevo.",
      );
      for (const job of deps.searches.listByStatus("running")) {
        if (!running.has(job.id) && running.size < MAX_RUNNING) launch(job);
      }
      kick();
    },
    kick,
    cancel(jobId) {
      const active = running.get(jobId);
      if (active !== undefined) {
        active.controller.abort();
        return true;
      }
      if (deps.searches.get(jobId)?.status === "queued") {
        deps.searches.setStatus(jobId, "cancelled");
        return true;
      }
      return false;
    },
    async idle() {
      while (running.size > 0) await Promise.all([...running.values()].map((r) => r.done));
    },
  };
}

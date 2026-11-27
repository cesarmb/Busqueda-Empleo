// Envoltura delgada: consulta el avance cada 3 s y pinta lo que calcula el modelo. Recibe el DOM, la red
// y el temporizador por parámetro para poder probarla sin navegador.
import type { MinimalDocument } from "./dom.js";
import { describeProgress, POLL_INTERVAL_MS } from "./search-progress-model.js";

export interface ProgressDeps {
  readonly document: MinimalDocument;
  readonly fetch: (url: string) => Promise<{ readonly ok: boolean; json(): Promise<unknown> }>;
  readonly setTimeout: (fn: () => void, ms: number) => void;
  /** Recarga la página para mostrar la tabla de resultados al terminar. */
  readonly reload: () => void;
}

/** Arranca el seguimiento; false si la página no tiene contenedor de avance. */
export function startSearchProgress(deps: ProgressDeps): boolean {
  const container = deps.document.querySelector("#search-progress");
  const url = container?.dataset.progressUrl;
  if (container === null || container === undefined || url === undefined) return false;

  const tick = async (): Promise<void> => {
    try {
      const res = await deps.fetch(url);
      if (!res.ok) throw new Error("Respuesta no válida");
      const view = describeProgress(await res.json());
      const status = deps.document.querySelector("#search-status");
      if (status !== null && view.statusText !== "") status.textContent = view.statusText;
      for (const p of view.portals) {
        const target = container.querySelector(`[data-portal="${p.id}"] .state`);
        if (target !== null) target.textContent = p.text;
      }
      if (view.done) {
        deps.reload();
        return;
      }
    } catch {
      // Sin red o respuesta inválida: se reintenta en el siguiente turno.
    }
    deps.setTimeout(() => void tick(), POLL_INTERVAL_MS);
  };

  deps.setTimeout(() => void tick(), 0);
  return true;
}

interface BrowserGlobals {
  readonly document?: MinimalDocument;
  readonly location?: { reload(): void };
  fetch?(
    url: string,
    init?: { credentials: "same-origin" },
  ): Promise<{ ok: boolean; json(): Promise<unknown> }>;
  setTimeout?(fn: () => void, ms: number): unknown;
}

const g = globalThis as BrowserGlobals;
if (g.document !== undefined && g.fetch !== undefined && g.setTimeout !== undefined) {
  const { document, fetch, setTimeout } = g;
  startSearchProgress({
    document,
    fetch: (url) => fetch.call(globalThis, url, { credentials: "same-origin" }),
    setTimeout: (fn, ms) => {
      setTimeout.call(globalThis, fn, ms);
    },
    reload: () => g.location?.reload(),
  });
}

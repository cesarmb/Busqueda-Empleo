// Envoltura delgada: consulta el avance cada 3 s y pinta lo que calcula el modelo. Recibe el DOM, la red
// y el temporizador por parámetro para poder probarla sin navegador.
import type { MinimalDocument } from "./dom.js";
import { describeProgress, elapsedClock, POLL_INTERVAL_MS, portalBarLabel } from "./search-progress-model.js";

const CLOCK_INTERVAL_MS = 1_000;

export interface ProgressDeps {
  readonly document: MinimalDocument;
  readonly fetch: (url: string) => Promise<{ readonly ok: boolean; json(): Promise<unknown> }>;
  readonly setTimeout: (fn: () => void, ms: number) => void;
  /** Recarga la página para mostrar los primeros resultados y la tabla completa al terminar. */
  readonly reload: () => void;
  /** Hora actual en milisegundos, para el reloj del panel del ranking. */
  readonly now?: () => number;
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
      const shown = Number(container.dataset.shownResults ?? "0");
      const view = describeProgress(await res.json(), Number.isFinite(shown) ? shown : 0);
      const status = deps.document.querySelector("#search-status");
      if (status !== null && view.statusText !== "") status.textContent = view.statusText;
      for (const p of view.portals) {
        const target = container.querySelector(`[data-portal="${p.id}"] .state`);
        if (target !== null) target.textContent = p.text;
        const time = container.querySelector(`[data-portal="${p.id}"] .time`);
        if (time !== null && p.time !== "") time.textContent = p.time;
        const bar = container.querySelector(`[data-portal="${p.id}"] .portal-bar`);
        bar?.setAttribute?.("class", `portal-bar ${p.state}`);
        bar?.setAttribute?.("aria-label", portalBarLabel(p.state));
      }
      const searchBar = deps.document.querySelector("#search-bar");
      searchBar?.setAttribute?.("max", String(Math.max(view.search.total, 1)));
      searchBar?.setAttribute?.("value", String(view.search.done));
      const searchDone = deps.document.querySelector("#search-done");
      if (searchDone !== null) searchDone.textContent = view.search.text;
      const searchFound = deps.document.querySelector("#search-found");
      if (searchFound !== null) searchFound.textContent = String(view.search.found);
      // Primera búsqueda: la página se pintó mientras buscaban los portales y no trae el panel del ranking.
      if (view.showRanking && deps.document.querySelector("#ranking-bar") === null) {
        deps.reload();
        return;
      }
      if (view.ranking !== null) {
        const count = deps.document.querySelector("#ranking-count");
        if (count !== null) count.textContent = view.ranking.text;
        const bar = deps.document.querySelector("#ranking-bar");
        bar?.setAttribute?.("max", String(view.ranking.total));
        bar?.setAttribute?.("value", String(view.ranking.scored));
      }
      if (view.done) {
        deps.reload();
        return;
      }
      if (view.showFirstResults) {
        // SC-002: los primeros resultados se muestran en cuanto un portal los guarda.
        deps.reload();
        return;
      }
      const notice = deps.document.querySelector("#new-results");
      const noticeText = deps.document.querySelector("#new-results-text");
      if (notice !== null && noticeText !== null && view.newResults > 0) {
        // Con resultados ya en pantalla no se recarga encima: se ofrece un enlace.
        noticeText.textContent = `Mostrar ${view.newResults} resultados nuevos`;
        notice.hidden = false;
      }
    } catch {
      // Sin red o respuesta inválida: se reintenta en el siguiente turno.
    }
    deps.setTimeout(() => void tick(), POLL_INTERVAL_MS);
  };

  // Relojes del avance general y del ranking: cuentan desde que empezaron, cada segundo.
  const now = deps.now ?? (() => Date.now());
  for (const id of ["#search-elapsed", "#ranking-elapsed"]) {
    const elapsed = deps.document.querySelector(id);
    if (elapsed === null || elapsed.dataset.startedAt === undefined) continue;
    const paint = (): void => {
      elapsed.textContent = elapsedClock(elapsed.dataset.startedAt, now());
      deps.setTimeout(paint, CLOCK_INTERVAL_MS);
    };
    paint();
  }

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

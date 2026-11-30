// Envoltura delgada del humanizador en vivo (002, FR-021): recalcula 150 ms después de cada cambio, pinta la capa
// de resaltado, la nota, las barras, el idioma y los faltantes, y habilita "Aprobar" solo si se puede. No usa la red:
// el servidor vuelve a calificar al aprobar. Recibe el DOM y los temporizadores por parámetro para probarla.
import { scoreText } from "../shared/humanizer/score.js";
import type { HumanizerLanguage } from "../shared/humanizer/types.js";
import { findingsHtml, highlightHtml, missingHtml, scoreView } from "./humanizer-live-model.js";

export const LIVE_DELAY_MS = 150;

export interface LiveElement {
  value?: string;
  textContent?: string | null;
  innerHTML?: string;
  disabled?: boolean;
  scrollTop?: number;
  setAttribute?(name: string, value: string): void;
  addEventListener?(type: string, listener: () => void): void;
}

export interface LiveDocument {
  querySelector(selector: string): LiveElement | null;
}

export interface LiveDeps {
  readonly document: LiveDocument;
  readonly setTimeout: (fn: () => void, ms: number) => number;
  readonly clearTimeout: (id: number) => void;
  readonly copy: (text: string) => Promise<void>;
}

export function startHumanizerLive(deps: LiveDeps): boolean {
  const $ = (selector: string) => deps.document.querySelector(selector);
  const editor = $("#quality-text");
  if (editor === null) return false;
  const language = $("#quality-language");
  let manual = false;
  let pending: number | undefined;

  const paint = (): void => {
    const text = editor.value ?? "";
    const chosen = language?.value;
    const score = scoreText(text, manual && (chosen === "es" || chosen === "en") ? { language: chosen } : {});
    const view = scoreView(score);
    const marks = $("#quality-marks");
    if (marks !== null) marks.innerHTML = highlightHtml(text, score.marks);
    const found = $("#quality-findings");
    if (found !== null) found.innerHTML = findingsHtml(text, score.marks);
    const total = $('[data-score="total"]');
    if (total !== null) total.textContent = view.total;
    for (const bar of view.bars) {
      const meter = $(`[data-bar="${bar.key}"]`);
      meter?.setAttribute?.("value", String(bar.value));
      if (meter !== null) meter.textContent = String(bar.value);
    }
    if (language !== null && !manual) language.value = view.language satisfies HumanizerLanguage;
    const missing = $("#quality-missing");
    if (missing !== null) missing.innerHTML = missingHtml(view.missing);
    const approve = $("#approve");
    if (approve !== null) approve.disabled = !view.approvable;
  };

  editor.addEventListener?.("input", () => {
    if (pending !== undefined) deps.clearTimeout(pending);
    pending = deps.setTimeout(() => {
      pending = undefined;
      paint();
    }, LIVE_DELAY_MS);
  });
  // La capa de resaltado sigue al editor cuando este se desplaza.
  editor.addEventListener?.("scroll", () => {
    const marks = $("#quality-marks");
    if (marks !== null) marks.scrollTop = editor.scrollTop ?? 0;
  });
  language?.addEventListener?.("change", () => {
    manual = true;
    paint();
  });
  $("#copy-text")?.addEventListener?.("click", () => {
    void deps.copy(editor.value ?? "");
  });
  paint();
  return true;
}

interface BrowserGlobals {
  readonly document?: LiveDocument;
  readonly navigator?: { readonly clipboard?: { writeText(text: string): Promise<void> } };
  setTimeout?(fn: () => void, ms: number): number;
  clearTimeout?(id: number): void;
}

const g = globalThis as BrowserGlobals;
if (g.document !== undefined && g.setTimeout !== undefined && g.clearTimeout !== undefined) {
  const { document, setTimeout, clearTimeout } = g;
  startHumanizerLive({
    document,
    setTimeout: (fn, ms) => setTimeout.call(globalThis, fn, ms),
    clearTimeout: (id) => clearTimeout.call(globalThis, id),
    copy: async (text) => {
      await g.navigator?.clipboard?.writeText(text);
    },
  });
}

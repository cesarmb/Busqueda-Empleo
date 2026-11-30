// Lógica pura del humanizador en vivo (002, FR-021, FR-023): el HTML de la capa de resaltado y lo que se pinta.

import { findings } from "../shared/humanizer/findings.js";
import { PARTS, type Score } from "../shared/humanizer/score.js";
import type { Mark } from "../shared/humanizer/types.js";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * HTML de la capa que va detrás del editor: el mismo texto, escapado, con cada marca envuelta en <mark>. Si dos
 * marcas se enciman gana la primera. El salto final iguala el alto con el del editor.
 */
export function highlightHtml(text: string, marks: readonly Mark[]): string {
  let out = "";
  let at = 0;
  for (const m of [...marks].sort((a, b) => a.start - b.start)) {
    if (m.start < at) continue;
    out += escapeHtml(text.slice(at, m.start));
    out += `<mark class="mark-${m.kind}" title="${escapeHtml(`${m.reason}. ${m.suggestion}`)}">${escapeHtml(
      text.slice(m.start, m.end),
    )}</mark>`;
    at = m.end;
  }
  return `${out}${escapeHtml(text.slice(at))}\n`;
}

export interface ScoreView {
  readonly total: string;
  readonly language: Score["language"];
  readonly approvable: boolean;
  readonly missing: readonly string[];
  readonly bars: readonly {
    readonly key: string;
    readonly name: string;
    readonly value: number;
    readonly low: boolean;
  }[];
}

export function scoreView(score: Score): ScoreView {
  return {
    total: score.tooShort ? "—" : String(score.total),
    language: score.language,
    approvable: score.approvable,
    missing: score.missing,
    bars: PARTS.map(({ key, name }) => ({ key, name, value: score[key], low: score[key] < 55 })),
  };
}

export function missingHtml(missing: readonly string[]): string {
  return missing.map((m) => `<li>${escapeHtml(m)}</li>`).join("");
}

/** La misma lista de hallazgos que pinta el servidor (findingsList), para actualizarla mientras se escribe. */
export function findingsHtml(text: string, marks: readonly Mark[]): string {
  const found = findings(text, marks);
  const items = found.items.map(
    (f) =>
      `<li><q>${escapeHtml(f.fragment)}</q> ${escapeHtml(f.reason)}. <span class="note">${escapeHtml(f.suggestion)}</span></li>`,
  );
  if (found.more > 0) items.push(`<li class="note">y ${found.more} más</li>`);
  return items.join("");
}

// Lo que marca el humanizador, como texto (002, FR-021; accesibilidad): el resaltado de color es decorativo y en el
// celular no hay "hover" para leer el motivo, así que cada marca también se lista con su motivo y su sugerencia.
// Lo usan el servidor y el navegador.
import type { Mark } from "./types.js";

export const MAX_FINDINGS = 8;
const MAX_FRAGMENT = 40;

export interface Finding {
  readonly fragment: string;
  readonly reason: string;
  readonly suggestion: string;
}

export interface Findings {
  readonly items: readonly Finding[];
  /** Cuántas marcas más hay fuera de la lista. */
  readonly more: number;
}

function fragmentOf(text: string, mark: Mark): string {
  if (mark.kind === "invisible") return "(carácter invisible)";
  const piece = text.slice(mark.start, mark.end).replace(/\s+/g, " ").trim();
  return piece.length > MAX_FRAGMENT ? `${piece.slice(0, MAX_FRAGMENT)}…` : piece;
}

export function findings(text: string, marks: readonly Mark[]): Findings {
  const sorted = [...marks].sort((a, b) => a.start - b.start);
  return {
    items: sorted
      .slice(0, MAX_FINDINGS)
      .map((m) => ({ fragment: fragmentOf(text, m), reason: m.reason, suggestion: m.suggestion })),
    more: Math.max(0, sorted.length - MAX_FINDINGS),
  };
}

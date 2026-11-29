// Vista previa de un post como se ve en el feed de LinkedIn (002, FR-018, research R10): se corta a las 3 líneas o a
// los 210 caracteres, lo que llegue primero, sin partir palabras, y se cuenta contra el máximo de 3,000.
import { MAX_POST_LENGTH } from "../../shared/humanizer/score.js";

export const PREVIEW_CHARS = 210;
export const PREVIEW_LINES = 3;

export interface LinkedinPreview {
  /** Lo que se ve antes de "…ver más". */
  readonly visible: string;
  /** Lo que queda oculto; vacío si cabe completo. */
  readonly hidden: string;
  readonly cut: boolean;
  readonly length: number;
  readonly overBy: number;
}

export function linkedinPreview(text: string): LinkedinPreview {
  let end = text.length;
  const lines = text.split("\n");
  if (lines.length > PREVIEW_LINES) end = lines.slice(0, PREVIEW_LINES).join("\n").length;
  if (end > PREVIEW_CHARS) {
    const space = text.lastIndexOf(" ", PREVIEW_CHARS);
    end = space > 0 ? space : PREVIEW_CHARS;
  }
  return {
    visible: text.slice(0, end),
    hidden: text.slice(end),
    cut: end < text.length,
    length: text.length,
    overBy: Math.max(0, text.length - MAX_POST_LENGTH),
  };
}

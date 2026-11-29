// Validación en la frontera de los formularios del Centro de calidad (002, FR-020, FR-025a; constitución II).
import type { StudioLanguage } from "../domain/studio/types.js";

/** Lo más largo que se acepta pegar; el máximo de LinkedIn (3,000) se avisa al calificar, no aquí. */
export const MAX_PASTE_LENGTH = 20_000;
export const REASON_MIN = 5;
export const REASON_MAX = 200;

export type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string };

export function parseText(raw: string | null | undefined): Parsed<string> {
  const text = (raw ?? "").replace(/\r\n/g, "\n");
  if (text.trim() === "") return { ok: false, message: "Pega o escribe el texto que quieres revisar." };
  if (text.length > MAX_PASTE_LENGTH) {
    return {
      ok: false,
      message: `El texto no puede pasar de ${MAX_PASTE_LENGTH.toLocaleString("en-US")} caracteres.`,
    };
  }
  return { ok: true, value: text };
}

export function parseLanguage(raw: string | null | undefined): StudioLanguage | undefined {
  return raw === "es" || raw === "en" ? raw : undefined;
}

export function parseReason(raw: string | null | undefined): Parsed<string> {
  const reason = (raw ?? "").trim();
  if (reason.length < REASON_MIN || reason.length > REASON_MAX) {
    return {
      ok: false,
      message: `Escribe por qué apruebas este borrador con excepción (de ${REASON_MIN} a ${REASON_MAX} caracteres).`,
    };
  }
  return { ok: true, value: reason };
}

export function parseManualStatus(raw: string | null | undefined): Parsed<"published" | "measured"> {
  return raw === "published" || raw === "measured"
    ? { ok: true, value: raw }
    : { ok: false, message: "Solo se puede marcar como Publicado o Medido." };
}

export const MAX_IDEA_LENGTH = 2000;

/** La idea del post; puede quedar vacía mientras se escribe, pero no pasar del máximo. */
export function parseIdea(raw: string | null | undefined): Parsed<string> {
  const idea = (raw ?? "").trim();
  if (idea.length > MAX_IDEA_LENGTH) {
    return {
      ok: false,
      message: `La idea no puede pasar de ${MAX_IDEA_LENGTH.toLocaleString("en-US")} caracteres.`,
    };
  }
  return { ok: true, value: idea };
}

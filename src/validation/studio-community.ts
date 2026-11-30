// Validación de los formularios de Comunidad (003, FR-011 a FR-016; constitución II).
import { MAX_COMMENT_TEXT, MAX_FOREIGN_TEXT } from "../domain/studio/writer-port.js";
import type { Parsed } from "./studio-forms.js";

const clean = (raw: string | null | undefined) => (raw ?? "").replace(/\r\n/g, "\n").trim();

/** El texto del post o comentario de otra persona, pegado o traído: de 1 a 3,000 caracteres. */
export function parseSourceText(raw: string | null | undefined): Parsed<string> {
  const text = clean(raw);
  if (text === "") return { ok: false, message: "Pega el texto del post, o tráelo con Apify." };
  if (text.length > MAX_FOREIGN_TEXT)
    return { ok: false, message: "El texto del post no puede pasar de 3,000 caracteres." };
  return { ok: true, value: text };
}

/** El comentario o la respuesta que se publica: de 1 a 1,250 caracteres (el máximo de LinkedIn). */
export function parseInteractionText(raw: string | null | undefined): Parsed<string> {
  const text = clean(raw);
  if (text === "") return { ok: false, message: "Escribe o elige el texto antes de publicarlo." };
  if (text.length > MAX_COMMENT_TEXT)
    return { ok: false, message: "LinkedIn acepta comentarios de hasta 1,250 caracteres." };
  return { ok: true, value: text };
}

/** La meta semanal de interacciones: un entero de 1 a 100 (FR-016). */
export function parseGoal(raw: string | null | undefined): Parsed<number> {
  const text = clean(raw);
  const n = /^\d{1,3}$/.test(text) ? Number(text) : Number.NaN;
  if (!Number.isInteger(n) || n < 1 || n > 100)
    return { ok: false, message: "La meta debe ser un número de 1 a 100." };
  return { ok: true, value: n };
}

/** La cuenta del plan (0–9) o ninguna. */
export function parseAccountIndex(raw: string | null | undefined): number | null {
  const text = clean(raw);
  return /^\d$/.test(text) ? Number(text) : null;
}

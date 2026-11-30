// Calificación de comentarios y respuestas (003, FR-013; cambio pedido el 2026-11-30). Son textos de una a tres frases:
// no se les pide un mínimo de frases y Ritmo y Datos concretos no deciden, porque en tan poco texto no miden nada útil.
// El total pondera Frases de relleno, Huella tipográfica y Naturalidad (umbral 70, como un post); solo las dos primeras
// son mínimos obligatorios (55): Naturalidad mide primera persona, y una pregunta a otra persona casi nunca la lleva.
import {
  APPROVAL_PART,
  APPROVAL_TOTAL,
  type PartName,
  type Parts,
  type Score,
  type ScoreOptions,
  scoreText,
} from "./score.js";

/** El máximo de LinkedIn para un comentario. */
export const MAX_COMMENT_LENGTH = 1250;

/** Lo que cuenta en un comentario, en orden de pantalla y con su peso. */
export const COMMENT_PARTS: readonly {
  readonly key: PartName;
  readonly name: string;
  readonly weight: number;
  /** true si debe llegar a 55 por sí solo. */
  readonly required: boolean;
}[] = [
  { key: "slop", name: "Frases de relleno", weight: 0.5, required: true },
  { key: "fingerprint", name: "Huella tipográfica", weight: 0.25, required: true },
  { key: "voice", name: "Naturalidad", weight: 0.25, required: false },
];

export function commentTotalOf(parts: Parts): number {
  return Math.round(COMMENT_PARTS.reduce((sum, { key, weight }) => sum + parts[key] * weight, 0));
}

export function scoreComment(text: string, options: ScoreOptions = {}): Score {
  const base = scoreText(text, options);
  const total = commentTotalOf(base);
  const length = text.trim().length;
  const missing: string[] = [];
  if (length === 0) missing.push("Escribe el comentario antes de publicarlo.");
  if (length > MAX_COMMENT_LENGTH)
    missing.push(
      `LinkedIn acepta comentarios de hasta ${MAX_COMMENT_LENGTH.toLocaleString("en-US")} caracteres.`,
    );
  if (length > 0 && total < APPROVAL_TOTAL)
    missing.push(`La puntuación total debe ser ${APPROVAL_TOTAL} o más (va en ${total}).`);
  if (length > 0) {
    for (const { key, name, required } of COMMENT_PARTS) {
      if (required && base[key] < APPROVAL_PART)
        missing.push(`${name} debe ser ${APPROVAL_PART} o más (va en ${base[key]}).`);
    }
  }
  return {
    ...base,
    total,
    tooShort: false,
    overBy: Math.max(0, length - MAX_COMMENT_LENGTH),
    approvable: missing.length === 0,
    missing,
  };
}

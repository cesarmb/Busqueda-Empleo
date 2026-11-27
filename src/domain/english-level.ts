import { normalizeText } from "./text.js";

/** Etiquetas fijas de FR-014 (el sufijo "(lectura técnica)" se agrega aparte). */
export const ENGLISH_LABELS = [
  "Inglés avanzado",
  "Inglés intermedio-avanzado",
  "Inglés intermedio",
  "Inglés básico",
  "Inglés (nivel no especificado)",
  "No especifica",
  "No verificado",
] as const;

export type EnglishLabel = (typeof ENGLISH_LABELS)[number];

const MENTION = /\b(ingles|english|bilingue|bilingual)\b/;
const BENEFIT = /\b(clases|cursos?|classes|lessons|apoyo)\s+(de\s+)?(ingles|english)\b/g;
const READING = /\b(lectura|reading|comprension de textos)\b/;

const LEVELS: readonly (readonly [EnglishLabel, RegExp])[] = [
  [
    "Inglés intermedio-avanzado",
    /\b(b2|upper[- ]intermediate|intermedio[- ]avanzado|intermedio a avanzado|intermediate[- ]advanced)\b/,
  ],
  [
    "Inglés avanzado",
    /\b(c1|c2|avanzado|advanced|fluent|fluido|fluency|nativo|native|bilingue|bilingual|100% en ingles)\b/,
  ],
  ["Inglés intermedio", /\b(b1|intermedio|intermediate|conversacional|conversational)\b/],
  ["Inglés básico", /\b(a1|a2|basico|basic)\b/],
];

/** Clasifica el requisito de inglés a partir de la descripción (null = no se leyó). */
export function classifyEnglish(description: string | null): string {
  if (description === null) return "No verificado";
  const text = normalizeText(description).replace(BENEFIT, " ");
  if (!MENTION.test(text)) return "No especifica";

  // Solo se mira el entorno de cada mención para no confundir otros "avanzado" del texto.
  const windows: string[] = [];
  const global = new RegExp(MENTION.source, "g");
  for (let m = global.exec(text); m !== null; m = global.exec(text)) {
    windows.push(text.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60));
  }
  const context = windows.join(" | ");

  const level = LEVELS.find(([, re]) => re.test(context))?.[0] ?? "Inglés (nivel no especificado)";
  return READING.test(context) ? `${level} (lectura técnica)` : level;
}

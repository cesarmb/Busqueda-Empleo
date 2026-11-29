// Puntuación humana de un texto (002, FR-020, FR-022, FR-025): cinco notas, su total ponderado, el idioma, las
// marcas para resaltar y lo que falta para aprobar. Igual en el navegador (al escribir) y en el servidor (al aprobar).
import { burstiness, fingerprint, slop, specificity, voice } from "./checks.js";
import { detectLanguage } from "./language.js";
import { sentences } from "./text.js";
import type { HumanizerLanguage, Mark, StepCounter } from "./types.js";

export const MAX_POST_LENGTH = 3000;
export const APPROVAL_TOTAL = 70;
export const APPROVAL_PART = 55;
const MIN_SENTENCES = 3;

export type PartName = "burstiness" | "specificity" | "slop" | "fingerprint" | "voice";
export type Parts = Readonly<Record<PartName, number>>;

/** Orden en pantalla y nombre visible de cada indicador, en español (el portal es para hispanohablantes). */
export const PARTS: readonly { readonly key: PartName; readonly name: string }[] = [
  { key: "burstiness", name: "Ritmo" },
  { key: "specificity", name: "Datos concretos" },
  { key: "slop", name: "Frases de relleno" },
  { key: "fingerprint", name: "Huella tipográfica" },
  { key: "voice", name: "Naturalidad" },
];

const WEIGHTS: Parts = { slop: 0.3, specificity: 0.2, voice: 0.2, burstiness: 0.15, fingerprint: 0.15 };

export function totalOf(parts: Parts): number {
  return Math.round(PARTS.reduce((sum, { key }) => sum + parts[key] * WEIGHTS[key], 0));
}

export function approval(total: number, parts: Parts): { approvable: boolean; missing: string[] } {
  const missing: string[] = [];
  if (total < APPROVAL_TOTAL) {
    missing.push(`La puntuación total debe ser ${APPROVAL_TOTAL} o más (va en ${total}).`);
  }
  for (const { key, name } of PARTS) {
    if (parts[key] < APPROVAL_PART)
      missing.push(`${name} debe ser ${APPROVAL_PART} o más (va en ${parts[key]}).`);
  }
  return { approvable: missing.length === 0, missing };
}

export interface Score extends Parts {
  readonly total: number;
  readonly language: HumanizerLanguage;
  readonly mixed: boolean;
  readonly approvable: boolean;
  readonly missing: readonly string[];
  readonly marks: readonly Mark[];
  readonly tooShort: boolean;
  /** Caracteres de más frente al máximo de LinkedIn; 0 si cabe. */
  readonly overBy: number;
}

export interface ScoreOptions {
  /** Idioma elegido a mano; sin él se detecta. */
  readonly language?: HumanizerLanguage;
  readonly counter?: StepCounter;
}

export function scoreText(text: string, options: ScoreOptions = {}): Score {
  const { counter } = options;
  const guess = detectLanguage(text);
  const language = options.language ?? guess.language;
  const slopResult = slop(text, language, counter);
  const fingerprintResult = fingerprint(text, language, counter);
  const parts: Parts = {
    burstiness: burstiness(text, counter).score,
    specificity: specificity(text, counter).score,
    slop: slopResult.score,
    fingerprint: fingerprintResult.score,
    voice: voice(text, language, counter).score,
  };
  const total = totalOf(parts);
  const marks = [...slopResult.marks, ...fingerprintResult.marks].sort((a, b) => a.start - b.start);
  const tooShort = sentences(text, counter).length < MIN_SENTENCES;
  const overBy = Math.max(0, text.length - MAX_POST_LENGTH);

  let { approvable, missing } = approval(total, parts);
  if (tooShort) {
    approvable = false;
    missing = [`El texto es muy corto para calificarlo: escribe al menos ${MIN_SENTENCES} frases.`];
  } else if (overBy > 0) {
    approvable = false;
    missing = [
      `Sobran ${overBy} caracteres: el máximo de LinkedIn es ${MAX_POST_LENGTH.toLocaleString("en-US")}.`,
      ...missing,
    ];
  }
  return { ...parts, total, language, mixed: guess.mixed, approvable, missing, marks, tooShort, overBy };
}

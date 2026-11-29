// Utilidades de texto del humanizador: frases y palabras, sin depender del idioma.
import type { StepCounter } from "./types.js";

const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’]*/gu;

export interface Token {
  readonly text: string;
  readonly start: number;
  /** true si la palabra abre una frase (su mayúscula no indica nombre propio). */
  readonly sentenceStart: boolean;
}

export function words(text: string, counter?: StepCounter): Token[] {
  const out: Token[] = [];
  let atSentenceStart = true;
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    const between = text.slice(last, m.index);
    if (/[.!?…¿¡\n]/.test(between)) atSentenceStart = true;
    out.push({ text: m[0], start: m.index, sentenceStart: atSentenceStart });
    atSentenceStart = false;
    last = m.index + m[0].length;
  }
  if (counter !== undefined) counter.steps += text.length;
  return out;
}

/** Frases: se cortan en . ! ? … y en saltos de línea; las que no tienen palabras se descartan. */
export function sentences(text: string, counter?: StepCounter): string[] {
  if (counter !== undefined) counter.steps += text.length;
  return text
    .split(/(?<=[.!?…])\s+|\n+/u)
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s));
}

export function clamp(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** 100 cuando `value` llega a `human`, 0 cuando llega a `machine`, lineal entre ambos. */
export function scale(value: number, human: number, machine: number): number {
  if (human === machine) return 100;
  return clamp(((value - machine) / (human - machine)) * 100);
}

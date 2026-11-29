// Tipos del humanizador (002, FR-020 a FR-025). Este código corre igual en el servidor y en el navegador.

export type HumanizerLanguage = "es" | "en";

export type MarkKind = "cliche" | "dash" | "invisible" | "typography";

/** Algo detectado en el texto, con su posición para resaltarlo. */
export interface Mark {
  readonly start: number;
  readonly end: number;
  readonly kind: MarkKind;
  readonly reason: string;
  readonly suggestion: string;
}

export interface CheckResult {
  readonly score: number;
  readonly marks: readonly Mark[];
}

/** Frase cliché: `pattern` es el texto o la expresión que la reconoce (sin distinguir mayúsculas). */
export interface LexiconEntry {
  readonly pattern: string;
  readonly reason: string;
  readonly suggestion: string;
}

/** Cuenta el trabajo hecho, para probar sin reloj que el costo crece de forma lineal (constitución I). */
export interface StepCounter {
  steps: number;
}

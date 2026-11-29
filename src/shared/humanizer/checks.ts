// Los cinco calificadores del humanizador, de 0 a 100: más alto es más humano (002, FR-020, research R4).
// Criterios propios de este proyecto; no reproducen el detector de ningún tercero (constitución 1.1.0).
import { LEXICON_EN } from "./lexicon-en.js";
import { LEXICON_ES } from "./lexicon-es.js";
import { scale, sentences, words } from "./text.js";
import type { CheckResult, HumanizerLanguage, LexiconEntry, Mark, StepCounter } from "./types.js";

/** Variación del largo de las frases (coeficiente de variación de su número de palabras). */
export function burstiness(text: string, counter?: StepCounter): CheckResult {
  const lengths = sentences(text, counter).map((s) => words(s, counter).length);
  if (lengths.length < 2) return { score: 50, marks: [] };
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const variance = lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / lengths.length;
  const cv = mean === 0 ? 0 : Math.sqrt(variance) / mean;
  return { score: scale(cv, 0.65, 0.15), marks: [] };
}

const MONTHS =
  /^(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|january|february|march|april|june|july|august|september|october|november|december)$/i;

/** Datos concretos por cada 100 palabras: cifras, meses, nombres propios y siglas. */
export function specificity(text: string, counter?: StepCounter): CheckResult {
  const tokens = words(text, counter);
  if (tokens.length === 0) return { score: 0, marks: [] };
  let markers = 0;
  for (const t of tokens) {
    const isNumber = /\p{N}/u.test(t.text);
    const isAcronym = /^\p{Lu}{2,}$/u.test(t.text);
    const isProperNoun = !t.sentenceStart && /^\p{Lu}/u.test(t.text);
    if (isNumber || isAcronym || isProperNoun || MONTHS.test(t.text)) markers += 1;
  }
  return { score: scale((markers / tokens.length) * 100, 5, 0.5), marks: [] };
}

const lexicons: Readonly<Record<HumanizerLanguage, readonly LexiconEntry[]>> = {
  es: LEXICON_ES,
  en: LEXICON_EN,
};
const compiled = new Map<LexiconEntry, RegExp>();

function regexFor(entry: LexiconEntry): RegExp {
  let re = compiled.get(entry);
  if (re === undefined) {
    // Límites de palabra con Unicode: \b no reconoce letras acentuadas.
    re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${entry.pattern})(?![\\p{L}\\p{N}])`, "giu");
    compiled.set(entry, re);
  }
  re.lastIndex = 0;
  return re;
}

/** Frases cliché del idioma por cada 100 palabras. */
export function slop(text: string, language: HumanizerLanguage, counter?: StepCounter): CheckResult {
  const marks: Mark[] = [];
  const normalized = text.replace(/’/g, "'");
  for (const entry of lexicons[language]) {
    if (counter !== undefined) counter.steps += text.length;
    for (const m of normalized.matchAll(regexFor(entry))) {
      const start = m.index;
      const end = start + m[0].length;
      if (marks.some((x) => start < x.end && end > x.start)) continue;
      marks.push({ start, end, kind: "cliche", reason: entry.reason, suggestion: entry.suggestion });
    }
  }
  marks.sort((a, b) => a.start - b.start);
  const total = words(text, counter).length;
  const density = total === 0 ? 0 : (marks.length / total) * 100;
  return { score: scale(density, 0, 4), marks };
}

const INVISIBLE = /\u200B|\u200C|\u200D|\u2060|\uFEFF|\u00AD/gu;

/** Marcas tipográficas por cada 1,000 caracteres: rayas, invisibles y, en inglés, comillas tipográficas. */
export function fingerprint(text: string, language: HumanizerLanguage, counter?: StepCounter): CheckResult {
  if (counter !== undefined) counter.steps += text.length * 3;
  const marks: Mark[] = [];
  const add = (start: number, length: number, kind: Mark["kind"], reason: string, suggestion: string) =>
    marks.push({ start, end: start + length, kind, reason, suggestion });

  for (const m of text.matchAll(/[—―]/gu)) {
    add(
      m.index,
      1,
      "dash",
      "Raya larga: marca típica de texto generado",
      "Usa una coma, un punto o paréntesis.",
    );
  }
  for (const m of text.matchAll(/–/gu)) {
    const before = text[m.index - 1] ?? "";
    const after = text[m.index + 1] ?? "";
    if (/\p{N}/u.test(before) && /\p{N}/u.test(after)) continue; // un rango, como 2020–2024
    add(m.index, 1, "dash", "Raya media usada como separador", "Usa una coma o un punto.");
  }
  for (const m of text.matchAll(INVISIBLE)) {
    add(
      m.index,
      1,
      "invisible",
      `Carácter invisible U+${(m[0].codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`,
      'Usa "Limpiar lo mecánico" para quitarlo.',
    );
  }
  if (language === "en") {
    for (const m of text.matchAll(/[“”]/gu)) {
      add(m.index, 1, "typography", "Comillas tipográficas", 'Usa comillas rectas (").');
    }
  }
  marks.sort((a, b) => a.start - b.start);
  const perThousand = text.length === 0 ? 0 : (marks.length / text.length) * 1000;
  return { score: scale(perThousand, 0, 8), marks };
}

const FIRST_PERSON: Readonly<Record<HumanizerLanguage, RegExp>> = {
  // En español también cuentan los verbos en pretérito de primera persona (dejé, armé, aprendí).
  es: /^(?:yo|me|mi|mis|mí|conmigo|nos|nosotros|nosotras|nuestro|nuestra|nuestros|nuestras|[\p{L}]+[éí])$/iu,
  en: /^(?:i|i'm|i've|i'd|i'll|me|my|mine|we|we're|we've|our|us)$/iu,
};

const IMPERSONAL: Readonly<Record<HumanizerLanguage, RegExp>> = {
  es: /(?<![\p{L}])(?:se recomienda|se debe|se deben|es fundamental|es importante|es esencial|es necesario|resulta (?:fundamental|clave|imprescindible)|cabe destacar)(?![\p{L}])/giu,
  en: /(?<![\p{L}])(?:it is important|it is essential|it is crucial|one must|one should|organizations should|it is recommended)(?![\p{L}])/giu,
};

const CONTRACTION = /^[\p{L}]+(?:n't|'re|'ve|'ll|'d|'m)$/iu;

/** Naturalidad: primera persona, preguntas, frases cortas sueltas y, en inglés, contracciones. */
export function voice(text: string, language: HumanizerLanguage, counter?: StepCounter): CheckResult {
  const tokens = words(text.replace(/’/g, "'"), counter);
  if (tokens.length === 0) return { score: 0, marks: [] };
  const per100 = (n: number) => (n / tokens.length) * 100;
  const firstPerson = scale(per100(tokens.filter((t) => FIRST_PERSON[language].test(t.text)).length), 6, 0);
  const asks = /[?¿!¡]/u.test(text) ? 100 : 40;
  const extra =
    language === "en"
      ? scale(per100(tokens.filter((t) => CONTRACTION.test(t.text)).length), 3, 0)
      : sentences(text, counter).some((s) => words(s).length <= 4)
        ? 100
        : 50;
  const impersonal = [...text.matchAll(IMPERSONAL[language])].length;
  const score = firstPerson * 0.6 + asks * 0.25 + extra * 0.15 - impersonal * 20;
  return { score: Math.max(0, Math.min(100, Math.round(score))), marks: [] };
}

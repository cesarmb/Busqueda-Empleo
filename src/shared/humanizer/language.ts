// Idioma de un texto por la proporción de palabras funcionales frecuentes (002, FR-022). Sin dependencias.
import { words } from "./text.js";
import type { HumanizerLanguage } from "./types.js";

// Se dejan fuera las que existen en ambos idiomas ("a", "me", "no", "he").
const ES = new Set(
  (
    "de la que el en y los del se las por un para con una su al lo como más pero sus le ya o fue este ha sí " +
    "porque esta entre cuando muy sin sobre también hasta hay donde quien desde todo nos durante mi yo es son " +
    "hoy ayer tuve fui era eso esto mis tu tus mí te hace dos tres años año"
  ).split(" "),
);
const EN = new Set(
  (
    "the of and to in is it you that was for on are as with his they i at be this have from or one had by but " +
    "not what all were we when your can there an each which do how their if will up about out then them so my " +
    "today learned wrong didn't i'm i've it's don't our would could should"
  ).split(" "),
);

export interface LanguageGuess {
  readonly language: HumanizerLanguage;
  /** true si hay bastante de los dos idiomas: se usa el de más palabras y se avisa. */
  readonly mixed: boolean;
}

export function detectLanguage(text: string): LanguageGuess {
  let es = 0;
  let en = 0;
  for (const { text: word } of words(text)) {
    const w = word.toLowerCase().replace(/’/g, "'");
    if (ES.has(w)) es += 1;
    if (EN.has(w)) en += 1;
  }
  const language: HumanizerLanguage = en > es ? "en" : "es";
  const minority = Math.min(es, en);
  const mixed = minority >= 3 && minority / (es + en) >= 0.25;
  return { language, mixed };
}

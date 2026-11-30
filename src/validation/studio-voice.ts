// Validación de la voz y de las historias del Story Bank (002, data-model.md; constitución II).
import type { StoryInput, StoryTopic, Voice } from "../domain/studio/types.js";
import type { Parsed } from "./studio-forms.js";

export const MAX_VOICE_TEXT = 1000;
export const MAX_VOICE_ITEMS = 50;
export const MAX_VOICE_ITEM = 60;
export const MAX_QUESTION = 500;
export const MAX_ANSWER = 4000;

export const STORY_TOPICS: readonly StoryTopic[] = [
  "role",
  "number",
  "turning_point",
  "lesson",
  "position",
  "other",
];

interface FormLike {
  get(name: string): string | null;
}

const FIELD_NAMES: Readonly<Record<keyof Voice, string>> = {
  whoIAm: "Quién soy",
  audience: "A quién le escribo",
  tone: "Cómo sueno",
  wordsIUse: "Palabras que uso",
  wordsIAvoid: "Palabras que evito",
  topics: "Temas",
};

/** Recorta cada renglón y quita los vacíos: así el texto sobrevive igual a la ida y vuelta por voice.md. */
const cleanText = (raw: string | null): string =>
  (raw ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join("\n");

const cleanList = (raw: string | null): string[] => [
  ...new Set(
    (raw ?? "")
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter((s) => s !== ""),
  ),
];

/** Revisa los límites de una voz, venga del formulario o de un voice.md. */
export function checkVoice(voice: Voice): Parsed<Voice> {
  for (const key of ["whoIAm", "audience", "tone"] as const) {
    if (voice[key].length > MAX_VOICE_TEXT) {
      return { ok: false, message: `"${FIELD_NAMES[key]}" no puede pasar de 1,000 caracteres.` };
    }
  }
  for (const key of ["wordsIUse", "wordsIAvoid", "topics"] as const) {
    if (voice[key].length > MAX_VOICE_ITEMS) {
      return { ok: false, message: `"${FIELD_NAMES[key]}" admite hasta ${MAX_VOICE_ITEMS} elementos.` };
    }
    if (voice[key].some((item) => item.length > MAX_VOICE_ITEM)) {
      return {
        ok: false,
        message: `Cada elemento de "${FIELD_NAMES[key]}" debe tener hasta ${MAX_VOICE_ITEM} caracteres.`,
      };
    }
  }
  return { ok: true, value: voice };
}

export function parseVoiceForm(form: FormLike): Parsed<Voice> {
  return checkVoice({
    whoIAm: cleanText(form.get("whoIAm")),
    audience: cleanText(form.get("audience")),
    tone: cleanText(form.get("tone")),
    wordsIUse: cleanList(form.get("wordsIUse")),
    wordsIAvoid: cleanList(form.get("wordsIAvoid")),
    topics: cleanList(form.get("topics")),
  });
}

export function isStoryTopic(value: string): value is StoryTopic {
  return (STORY_TOPICS as readonly string[]).includes(value);
}

export function parseStoryForm(form: FormLike): Parsed<StoryInput> {
  const topic = form.get("topic") ?? "";
  if (!isStoryTopic(topic)) return { ok: false, message: "Elige el tema de la historia." };
  const question = (form.get("question") ?? "").trim();
  if (question.length > MAX_QUESTION) {
    return { ok: false, message: "La pregunta no puede pasar de 500 caracteres." };
  }
  const answer = (form.get("answer") ?? "").replace(/\r\n/g, "\n").trim();
  if (answer.length === 0) return { ok: false, message: "Escribe tu respuesta antes de guardarla." };
  if (answer.length > MAX_ANSWER) {
    return { ok: false, message: "La respuesta no puede pasar de 4,000 caracteres." };
  }
  return { ok: true, value: { topic, question, answer } };
}

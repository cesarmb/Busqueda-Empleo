// voice.md de ida y vuelta (002, FR-006, research R8): secciones ## con viñetas "- **Campo:** valor", el formato de
// texto de las skills de Claude Code. Leer un formato no copia contenido de terceros. Lo que no se reconoce se informa.
import type { Voice } from "../types.js";

type TextField = "whoIAm" | "audience" | "tone";
type ListField = "wordsIUse" | "wordsIAvoid" | "topics";
type Field = TextField | ListField;

const LABELS: Readonly<Record<Field, string>> = {
  whoIAm: "Who I am",
  audience: "Audience",
  tone: "Tone",
  wordsIUse: "Words I use",
  wordsIAvoid: "Words I avoid",
  topics: "Topics",
};

/** Nombres aceptados al importar, en minúsculas y sin acentos. */
const ALIASES: Readonly<Record<string, Field>> = {
  "who i am": "whoIAm",
  "quien soy": "whoIAm",
  audience: "audience",
  "a quien le escribo": "audience",
  audiencia: "audience",
  tone: "tone",
  tono: "tone",
  "words i use": "wordsIUse",
  "palabras que uso": "wordsIUse",
  "words i avoid": "wordsIAvoid",
  "palabras que evito": "wordsIAvoid",
  topics: "topics",
  temas: "topics",
};

const LISTS: ReadonlySet<Field> = new Set<Field>(["wordsIUse", "wordsIAvoid", "topics"]);

const normalize = (label: string) => label.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

export function exportVoiceMd(voice: Voice): string {
  const text = (field: TextField) => {
    const [first = "", ...rest] = voice[field].split("\n");
    return [`- **${LABELS[field]}:** ${first}`.trimEnd(), ...rest.map((line) => `  ${line}`)];
  };
  const list = (field: ListField) => `- **${LABELS[field]}:** ${voice[field].join(", ")}`.trimEnd();
  return `${[
    "# VOICE",
    "",
    "## Identity",
    ...text("whoIAm"),
    ...text("audience"),
    ...text("tone"),
    "",
    "## Words",
    list("wordsIUse"),
    list("wordsIAvoid"),
    "",
    "## Topics",
    list("topics"),
  ].join("\n")}\n`;
}

export interface VoiceImport {
  readonly voice: Voice;
  /** Líneas con texto que no se reconocieron, tal como venían. */
  readonly ignored: readonly string[];
}

const BULLET = /^[-*]\s+(?:\*\*)?([^:*]+?)(?::\*\*|\*\*:|:)\s*(.*)$/;

export function importVoiceMd(text: string): VoiceImport {
  const texts: Record<TextField, string[]> = { whoIAm: [], audience: [], tone: [] };
  const lists: Record<ListField, string[]> = { wordsIUse: [], wordsIAvoid: [], topics: [] };
  const ignored: string[] = [];
  let current: TextField | null = null;
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    if (raw.trim() === "") continue;
    // Una línea con sangría continúa el texto del campo anterior.
    if (current !== null && /^\s{2,}\S/.test(raw)) {
      texts[current].push(raw.trim());
      continue;
    }
    current = null;
    if (raw.startsWith("#")) continue;
    const m = BULLET.exec(raw.trim());
    const field = m === null ? undefined : ALIASES[normalize(m[1] ?? "")];
    if (m === null || field === undefined) {
      ignored.push(raw.trim());
      continue;
    }
    const value = (m[2] ?? "").trim();
    if (LISTS.has(field)) {
      lists[field as ListField] = value
        .split(/[,;]/)
        .map((s) => s.trim())
        .filter((s) => s !== "");
    } else {
      current = field as TextField;
      texts[current] = value === "" ? [] : [value];
    }
  }
  return {
    voice: {
      whoIAm: texts.whoIAm.join("\n"),
      audience: texts.audience.join("\n"),
      tone: texts.tone.join("\n"),
      wordsIUse: lists.wordsIUse,
      wordsIAvoid: lists.wordsIAvoid,
      topics: lists.topics,
    },
    ignored,
  };
}

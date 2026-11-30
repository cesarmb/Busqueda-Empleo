// Puerto de la IA del estudio (002, contracts/studio-writer.md). Lo implementan los adaptadores de Claude, ChatGPT y
// Gemini; solo lo llaman las rutas que gastan saldo, después de verificar el consentimiento del estudio.
import type { AiProvider, RankingError } from "../ranking-provider.js";
import type { HookFormula } from "./hook-formulas.js";
import type { Story, StoryTopic, StudioLanguage, Voice } from "./types.js";

export interface DraftRequest {
  readonly idea: string;
  readonly formula: HookFormula;
  readonly language: StudioLanguage;
  readonly voice: Voice | null;
  /** Hasta 12, las más recientes. */
  readonly stories: readonly Story[];
}

export interface PostDraft {
  readonly hooks: readonly string[];
  readonly body: string;
}

export type StudioOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: RankingError };

export interface InterviewRequest {
  readonly language: StudioLanguage;
  readonly voice: Voice | null;
  /** Los temas de las historias ya guardadas. */
  readonly coveredTopics: readonly StoryTopic[];
  /** Las últimas 5 preguntas hechas; la nueva debe ser distinta. */
  readonly recentQuestions: readonly string[];
}

export interface InterviewQuestion {
  readonly topic: StoryTopic;
  readonly question: string;
}

export interface StudioWriter {
  readonly id: AiProvider;
  draftPost(apiKey: string, request: DraftRequest, signal: AbortSignal): Promise<StudioOutcome<PostDraft>>;
  nextQuestion(
    apiKey: string,
    request: InterviewRequest,
    signal: AbortSignal,
  ): Promise<StudioOutcome<InterviewQuestion>>;
}

export const RECENT_QUESTIONS = 5;
export const INTERVIEW_TOPICS: readonly StoryTopic[] = [
  "role",
  "number",
  "turning_point",
  "lesson",
  "position",
  "other",
];

export const MAX_STORIES = 12;
export const MAX_HOOK = 300;
export const MAX_BODY = 2700;

/** Esquema de la salida, sin límites numéricos (no todos los proveedores los aceptan); los exige la validación. */
export const POST_DRAFT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["hooks", "body"],
  properties: {
    hooks: { type: "array", items: { type: "string" } },
    body: { type: "string" },
  },
} as const;

function voiceLines(voice: Voice | null): string {
  if (voice === null) return "No hay perfil de voz: escribe en primera persona, claro y directo.";
  const list = (items: readonly string[]) => (items.length === 0 ? "(sin datos)" : items.join(", "));
  return [
    `Quién es: ${voice.whoIAm || "(sin datos)"}`,
    `A quién le escribe: ${voice.audience || "(sin datos)"}`,
    `Cómo suena: ${voice.tone || "(sin datos)"}`,
    `Palabras que usa: ${list(voice.wordsIUse)}`,
    `Palabras que evita: ${list(voice.wordsIAvoid)}`,
  ].join("\n");
}

/** Instrucciones del borrador. Fijan las reglas del contrato: idioma, voz, datos reales y formato de salida. */
export function buildDraftInstructions(request: DraftRequest): string {
  const language = request.language === "es" ? "español" : "inglés";
  const stories =
    request.stories.length === 0
      ? "(No hay historias guardadas.)"
      : request.stories
          .slice(0, MAX_STORIES)
          .map((s, i) => `${i + 1}. ${s.answer}`)
          .join("\n");
  const f = request.formula;
  return [
    `Escribe un post de LinkedIn en ${language} para la persona que se describe abajo.`,
    "",
    `Fórmula de gancho: ${f.id} ${f.name}. Propósito: ${f.purpose} Plantilla: ${f.template} Evita: ${f.trap}`,
    "",
    "Voz de la persona:",
    voiceLines(request.voice),
    "",
    "Historias reales de su carrera (usa solo estos datos):",
    stories,
    "",
    `Idea del post: ${request.idea}`,
    "",
    "Reglas:",
    `- Escribe en ${language}, en primera persona y con la voz descrita.`,
    "- Usa solo números, empresas, cargos y resultados que estén en la idea o en las historias; no inventes ninguno.",
    "- No uses rayas largas ni frases de relleno; nada de hashtags salvo que la idea los traiga.",
    "- Párrafos de una o dos frases. Un cierre con una pregunta concreta está bien.",
    `- Devuelve un JSON con "hooks" (exactamente 3 ganchos distintos de una o dos líneas, de hasta ${MAX_HOOK} caracteres) y "body" (el resto del post sin el gancho, de hasta ${MAX_BODY} caracteres).`,
  ].join("\n");
}

/** Esquema de la pregunta de la entrevista; la longitud y que no se repita los exige la validación. */
export const INTERVIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["topic", "question"],
  properties: {
    topic: { type: "string", enum: ["role", "number", "turning_point", "lesson", "position", "other"] },
    question: { type: "string" },
  },
} as const;

const TOPIC_NAMES: Readonly<Record<StoryTopic, string>> = {
  role: "roles y responsabilidades",
  number: "números y resultados medibles",
  turning_point: "momentos clave",
  lesson: "aprendizajes",
  position: "posturas y opiniones",
  other: "otros temas",
};

/** Instrucciones de la entrevista: una sola pregunta concreta sobre la carrera, que no repita las recientes. */
export function buildInterviewInstructions(request: InterviewRequest): string {
  const language = request.language === "es" ? "español" : "inglés";
  const covered = [...new Set(request.coveredTopics)].map((t) => TOPIC_NAMES[t]);
  const missing = INTERVIEW_TOPICS.filter((t) => t !== "other" && !request.coveredTopics.includes(t)).map(
    (t) => `${t} (${TOPIC_NAMES[t]})`,
  );
  const recent = request.recentQuestions.slice(0, RECENT_QUESTIONS);
  return [
    `Entrevista a esta persona sobre su carrera para reunir material real para sus posts de LinkedIn. Pregunta en ${language}.`,
    "",
    "Voz de la persona:",
    voiceLines(request.voice),
    "",
    `Temas ya cubiertos: ${covered.length === 0 ? "ninguno" : covered.join(", ")}.`,
    `Temas que faltan: ${missing.length === 0 ? "ninguno; profundiza en el que tenga menos detalle" : missing.join(", ")}.`,
    "",
    "Preguntas recientes (no repitas ninguna ni su idea):",
    recent.length === 0 ? "(ninguna)" : recent.map((q) => `- ${q}`).join("\n"),
    "",
    "Reglas:",
    "- Haz una sola pregunta abierta y concreta, que pida hechos: fechas, números, empresas, cargos o decisiones.",
    "- Prefiere un tema que falte. No supongas datos que la persona no ha dado.",
    `- Devuelve un JSON con "topic" (uno de: ${INTERVIEW_TOPICS.join(", ")}) y "question" (de 10 a 500 caracteres).`,
  ].join("\n");
}

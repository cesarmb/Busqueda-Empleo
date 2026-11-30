// Validación en la frontera de lo que devuelve la IA del estudio (002, contracts/studio-writer.md; constitución II).
import {
  type ClassifiedPerson,
  INTERVIEW_TOPICS,
  type InterviewQuestion,
  MAX_BODY,
  MAX_CLASS_REASON,
  MAX_COMMENT_TEXT,
  MAX_COMMENTS,
  MAX_HOOK,
  type PostDraft,
} from "../domain/studio/writer-port.js";

export type OutputValidation<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: string };

export function validatePostDraft(text: string): OutputValidation<PostDraft> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: "La respuesta no es JSON" };
  }
  if (typeof data !== "object" || data === null) return { ok: false, reason: "La respuesta no es un objeto" };
  const { hooks, body } = data as { hooks?: unknown; body?: unknown };
  if (!Array.isArray(hooks) || hooks.length !== 3) return { ok: false, reason: "Se esperaban 3 ganchos" };
  const clean: string[] = [];
  for (const hook of hooks) {
    if (typeof hook !== "string") return { ok: false, reason: "Un gancho no es texto" };
    const h = hook.trim();
    if (h.length === 0 || h.length > MAX_HOOK)
      return { ok: false, reason: `Un gancho no mide de 1 a ${MAX_HOOK}` };
    clean.push(h);
  }
  if (typeof body !== "string") return { ok: false, reason: "El cuerpo no es texto" };
  const b = body.trim();
  if (b.length === 0 || b.length > MAX_BODY)
    return { ok: false, reason: `El cuerpo no mide de 1 a ${MAX_BODY}` };
  return { ok: true, value: { hooks: clean, body: b } };
}

const sameQuestion = (a: string) => a.trim().toLowerCase().replace(/\s+/g, " ");

/** Tema válido, pregunta de 10 a 500 caracteres y distinta de las recientes. */
export function validateInterviewQuestion(
  text: string,
  recent: readonly string[],
): OutputValidation<InterviewQuestion> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: "La respuesta no es JSON" };
  }
  if (typeof data !== "object" || data === null || Array.isArray(data))
    return { ok: false, reason: "La respuesta no es un objeto" };
  const { topic, question } = data as { topic?: unknown; question?: unknown };
  const found = INTERVIEW_TOPICS.find((t) => t === topic);
  if (found === undefined) return { ok: false, reason: "Tema desconocido" };
  if (typeof question !== "string") return { ok: false, reason: "La pregunta no es texto" };
  const q = question.trim();
  if (q.length < 10 || q.length > 500) return { ok: false, reason: "La pregunta no mide de 10 a 500" };
  if (recent.some((r) => sameQuestion(r) === sameQuestion(q)))
    return { ok: false, reason: "Pregunta repetida" };
  return { ok: true, value: { topic: found, question: q } };
}

function parse(text: string): Record<string, unknown> | null {
  try {
    const data: unknown = JSON.parse(text);
    return typeof data === "object" && data !== null && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** De 1 a 3 comentarios distintos de 1 a 1,250 caracteres. */
export function validateComments(text: string): OutputValidation<{ readonly comments: readonly string[] }> {
  const data = parse(text);
  if (data === null) return { ok: false, reason: "La respuesta no es un objeto JSON" };
  const { comments } = data;
  if (!Array.isArray(comments) || comments.length === 0 || comments.length > MAX_COMMENTS)
    return { ok: false, reason: `Se esperaban de 1 a ${MAX_COMMENTS} comentarios` };
  const clean: string[] = [];
  for (const c of comments) {
    if (typeof c !== "string") return { ok: false, reason: "Un comentario no es texto" };
    const t = c.trim();
    if (t.length === 0 || t.length > MAX_COMMENT_TEXT)
      return { ok: false, reason: `Un comentario no mide de 1 a ${MAX_COMMENT_TEXT}` };
    if (clean.some((x) => sameQuestion(x) === sameQuestion(t)))
      return { ok: false, reason: "Comentarios repetidos" };
    clean.push(t);
  }
  return { ok: true, value: { comments: clean } };
}

export function validateReply(text: string): OutputValidation<{ readonly reply: string }> {
  const data = parse(text);
  if (data === null) return { ok: false, reason: "La respuesta no es un objeto JSON" };
  const reply = typeof data.reply === "string" ? data.reply.trim() : "";
  if (reply.length === 0 || reply.length > MAX_COMMENT_TEXT)
    return { ok: false, reason: `La respuesta no mide de 1 a ${MAX_COMMENT_TEXT}` };
  return { ok: true, value: { reply } };
}

const CLASSES: readonly ClassifiedPerson["class"][] = ["peer", "recruiter", "buyer", "other"];

/** Una clase válida para cada id pedido; los que no se pidieron o vienen mal se descartan. */
export function validateClassified(
  text: string,
  requested: ReadonlySet<string>,
): OutputValidation<{ readonly people: readonly ClassifiedPerson[] }> {
  const data = parse(text);
  if (data === null || !Array.isArray(data.people))
    return { ok: false, reason: "Se esperaba una lista de personas" };
  const out: ClassifiedPerson[] = [];
  for (const raw of data.people) {
    if (typeof raw !== "object" || raw === null) continue;
    const { id, class: value, reason } = raw as Record<string, unknown>;
    const found = CLASSES.find((c) => c === value);
    if (typeof id !== "string" || !requested.has(id) || found === undefined) continue;
    if (out.some((p) => p.id === id)) continue;
    const why =
      typeof reason === "string" ? reason.replace(/\s+/g, " ").trim().slice(0, MAX_CLASS_REASON) : "";
    out.push({ id, class: found, reason: why === "" ? "clasificado por la IA" : why });
  }
  return { ok: true, value: { people: out } };
}

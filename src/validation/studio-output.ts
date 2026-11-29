// Validación en la frontera de lo que devuelve la IA del estudio (002, contracts/studio-writer.md; constitución II).
import { MAX_BODY, MAX_HOOK, type PostDraft } from "../domain/studio/writer-port.js";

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

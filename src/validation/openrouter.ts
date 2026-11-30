// 004, research R5 y FR-005: el identificador del modelo que la persona escribe en Conectar, `autor/modelo` con un
// sufijo `:variante` opcional. Se limpia (espacios y minúsculas) antes de validarlo; los gratuitos no se aceptan.

export type ModelIdResult =
  | { readonly ok: true; readonly model: string }
  | { readonly ok: false; readonly error: "format" | "free" };

const MAX_LENGTH = 100;
const PART = "[a-z0-9._-]+";
const MODEL_ID = new RegExp(`^${PART}/${PART}(:${PART})?$`);

export function validateOpenRouterModel(raw: string): ModelIdResult {
  const model = raw.trim().toLowerCase();
  if (model.length === 0 || model.length > MAX_LENGTH || !MODEL_ID.test(model))
    return { ok: false, error: "format" };
  if (model.endsWith(":free")) return { ok: false, error: "free" };
  return { ok: true, model };
}

/** `autor/modelo:variante` → `autor/modelo`, para consultar `/models/{author}/{slug}/endpoints`. */
export function modelSlug(model: string): string {
  return model.split(":")[0] ?? model;
}

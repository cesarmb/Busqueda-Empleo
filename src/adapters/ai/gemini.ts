// Proveedor Gemini por `generateContent` con `fetch` (research R10): el CV como dato en línea (no se sube a
// Files) y salida JSON con esquema. La llave va en la cabecera `x-goog-api-key`, nunca en la URL.
import type { HttpClient, HttpResponse } from "../../domain/ports.js";
import type { ProviderErrorDetail, RankingError, RankingProvider } from "../../domain/ranking-provider.js";
import {
  asArray,
  asRecord,
  base64,
  httpErrorDetail,
  networkErrorDetail,
  PORTABLE_RANKING_SCHEMA,
  parseJson,
  toOutcome,
} from "./common.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const BLOCKED = new Set(["SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY", "RECITATION"]);

function mapError(res: HttpResponse): RankingError {
  if (res.status === 401 || res.status === 403) return "invalid_key";
  const error = asRecord(parseJson(res.body).error);
  const reasons = asArray(error.details).map((d) => d.reason);
  if (reasons.includes("API_KEY_INVALID") || error.status === "UNAUTHENTICATED") return "invalid_key";
  if (res.status === 429 || error.status === "RESOURCE_EXHAUSTED") return "no_credit";
  if (res.status === 404 || error.status === "NOT_FOUND") return "model_unavailable";
  return "unavailable";
}

export function createGeminiProvider(deps: {
  readonly http: HttpClient;
  readonly model: string;
  /** Recibe el detalle técnico cuando la llamada falla, para dejarlo en el registro. */
  readonly report?: (detail: ProviderErrorDetail) => void;
}): RankingProvider {
  return {
    id: "gemini",

    async validateKey(apiKey) {
      try {
        const res = await deps.http.request({
          url: `${BASE}/models?pageSize=1`,
          headers: { "x-goog-api-key": apiKey },
        });
        return res.status === 200;
      } catch {
        return false;
      }
    },

    async rank(apiKey, request, signal) {
      let res: HttpResponse;
      try {
        res = await deps.http.request({
          url: `${BASE}/models/${encodeURIComponent(deps.model)}:generateContent`,
          method: "POST",
          signal,
          headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  { inlineData: { mimeType: "application/pdf", data: base64(request.cvPdf) } },
                  { text: request.instructions },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: "application/json",
              responseJsonSchema: PORTABLE_RANKING_SCHEMA,
            },
          }),
        });
      } catch (error) {
        deps.report?.(networkErrorDetail("gemini", error));
        return { ok: false, error: "unavailable" };
      }
      if (res.status !== 200) {
        deps.report?.(httpErrorDetail("gemini", res));
        return { ok: false, error: mapError(res) };
      }

      const data = parseJson(res.body);
      if (asRecord(data.promptFeedback).blockReason !== undefined) return { ok: false, error: "refused" };
      const candidate = asArray(data.candidates)[0];
      if (candidate === undefined) return { ok: false, error: "invalid_output" };
      if (BLOCKED.has(String(candidate.finishReason))) return { ok: false, error: "refused" };
      if (candidate.finishReason !== "STOP") return { ok: false, error: "invalid_output" };
      const text = asArray(asRecord(candidate.content).parts)
        .filter((p) => p.thought !== true)
        .map((p) => (typeof p.text === "string" ? p.text : ""))
        .join("");
      return toOutcome(text, request.vacancies);
    },
  };
}

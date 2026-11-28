// Proveedor ChatGPT por la Responses API con `fetch` (research R10): el CV como archivo en línea, salida con
// esquema JSON estricto y `store: false` para que OpenAI no guarde la respuesta (FR-017e).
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

const BASE = "https://api.openai.com/v1";

function mapError(res: HttpResponse): RankingError {
  if (res.status === 401 || res.status === 403) return "invalid_key";
  const error = asRecord(parseJson(res.body).error);
  if (error.code === "insufficient_quota" || error.type === "insufficient_quota") return "no_credit";
  if (res.status === 404 || error.code === "model_not_found") return "model_unavailable";
  return "unavailable";
}

export function createOpenAiProvider(deps: {
  readonly http: HttpClient;
  readonly model: string;
  /** Recibe el detalle técnico cuando la llamada falla, para dejarlo en el registro. */
  readonly report?: (detail: ProviderErrorDetail) => void;
}): RankingProvider {
  return {
    id: "openai",

    async validateKey(apiKey) {
      try {
        const res = await deps.http.request({
          url: `${BASE}/models`,
          headers: { authorization: `Bearer ${apiKey}` },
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
          url: `${BASE}/responses`,
          method: "POST",
          signal,
          headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
          body: JSON.stringify({
            model: deps.model,
            store: false,
            input: [
              {
                role: "user",
                content: [
                  {
                    type: "input_file",
                    filename: "cv.pdf",
                    file_data: `data:application/pdf;base64,${base64(request.cvPdf)}`,
                  },
                  { type: "input_text", text: request.instructions },
                ],
              },
            ],
            text: {
              format: {
                type: "json_schema",
                name: "rankings",
                schema: PORTABLE_RANKING_SCHEMA,
                strict: true,
              },
            },
          }),
        });
      } catch (error) {
        deps.report?.(networkErrorDetail("openai", error));
        return { ok: false, error: "unavailable" };
      }
      if (res.status !== 200) {
        deps.report?.(httpErrorDetail("openai", res));
        return { ok: false, error: mapError(res) };
      }

      const data = parseJson(res.body);
      if (data.status !== "completed") {
        const reason = asRecord(data.incomplete_details).reason;
        return { ok: false, error: reason === "content_filter" ? "refused" : "invalid_output" };
      }
      const content = asArray(data.output)
        .filter((item) => item.type === "message")
        .flatMap((item) => asArray(item.content));
      if (content.some((c) => c.type === "refusal")) return { ok: false, error: "refused" };
      const text = content
        .filter((c) => c.type === "output_text")
        .map((c) => (typeof c.text === "string" ? c.text : ""))
        .join("");
      return toOutcome(text, request.vacancies);
    },
  };
}

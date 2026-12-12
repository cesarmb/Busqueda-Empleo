// Proveedor Gemini por `generateContent` con `fetch` (research R10): el CV como dato en línea (no se sube a
// Files) y salida JSON con esquema. La llave va en la cabecera `x-goog-api-key`, nunca en la URL.
// También escribe los borradores del estudio de LinkedIn (002, contracts/studio-writer.md), solo con texto.
import type { HttpClient, HttpResponse } from "../../domain/ports.js";
import type { ProviderErrorDetail, RankingError, RankingProvider } from "../../domain/ranking-provider.js";
import {
  buildClassifyInstructions,
  buildCommentsInstructions,
  buildDraftInstructions,
  buildInterviewInstructions,
  buildProfileProposalInstructions,
  buildProfileScoreInstructions,
  buildReplyInstructions,
  CLASSIFY_SCHEMA,
  COMMENTS_SCHEMA,
  INTERVIEW_SCHEMA,
  POST_DRAFT_SCHEMA,
  PROFILE_PROPOSAL_SCHEMA,
  PROFILE_SCORE_SCHEMA,
  REPLY_SCHEMA,
  type StudioWriter,
} from "../../domain/studio/writer-port.js";
import {
  asArray,
  asRecord,
  base64,
  classifyOutcome,
  commentsOutcome,
  draftOutcome,
  httpErrorDetail,
  interviewOutcome,
  networkErrorDetail,
  PORTABLE_RANKING_SCHEMA,
  parseJson,
  profileProposalOutcome,
  profileScoreOutcome,
  replyOutcome,
  type TextOutcome,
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
}): RankingProvider & StudioWriter {
  /** Una llamada a `generateContent` con salida JSON según `schema`: devuelve el texto o el error mapeado. */
  async function generate(
    apiKey: string,
    parts: readonly Record<string, unknown>[],
    schema: unknown,
    signal: AbortSignal,
  ): Promise<TextOutcome> {
    let res: HttpResponse;
    try {
      res = await deps.http.request({
        url: `${BASE}/models/${encodeURIComponent(deps.model)}:generateContent`,
        method: "POST",
        signal,
        headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema },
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
    return { ok: true, text };
  }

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

    async rank({ apiKey }, request, signal) {
      const outcome = await generate(
        apiKey,
        [
          { inlineData: { mimeType: "application/pdf", data: base64(request.cvPdf) } },
          { text: request.instructions },
        ],
        PORTABLE_RANKING_SCHEMA,
        signal,
      );
      return outcome.ok ? toOutcome(outcome.text, request.vacancies) : outcome;
    },

    async draftPost({ apiKey }, request, signal) {
      const outcome = await generate(
        apiKey,
        [{ text: buildDraftInstructions(request) }],
        POST_DRAFT_SCHEMA,
        signal,
      );
      return draftOutcome("gemini", outcome, deps.report);
    },

    async nextQuestion({ apiKey }, request, signal) {
      const outcome = await generate(
        apiKey,
        [{ text: buildInterviewInstructions(request) }],
        INTERVIEW_SCHEMA,
        signal,
      );
      return interviewOutcome("gemini", outcome, request.recentQuestions, deps.report);
    },

    async draftComments({ apiKey }, request, signal) {
      const outcome = await generate(
        apiKey,
        [{ text: buildCommentsInstructions(request) }],
        COMMENTS_SCHEMA,
        signal,
      );
      return commentsOutcome("gemini", outcome, deps.report);
    },

    async draftReply({ apiKey }, request, signal) {
      const outcome = await generate(
        apiKey,
        [{ text: buildReplyInstructions(request) }],
        REPLY_SCHEMA,
        signal,
      );
      return replyOutcome("gemini", outcome, deps.report);
    },

    async classifyPeople({ apiKey }, request, signal) {
      const outcome = await generate(
        apiKey,
        [{ text: buildClassifyInstructions(request) }],
        CLASSIFY_SCHEMA,
        signal,
      );
      return classifyOutcome("gemini", outcome, request, deps.report);
    },

    async scoreProfile({ apiKey }, request, signal) {
      const outcome = await generate(
        apiKey,
        [{ text: buildProfileScoreInstructions(request) }],
        PROFILE_SCORE_SCHEMA,
        signal,
      );
      return profileScoreOutcome("gemini", outcome, deps.report);
    },

    async proposeProfile({ apiKey }, request, signal) {
      const outcome = await generate(
        apiKey,
        [{ text: buildProfileProposalInstructions(request) }],
        PROFILE_PROPOSAL_SCHEMA,
        signal,
      );
      return profileProposalOutcome("gemini", outcome, request, deps.report);
    },
  };
}

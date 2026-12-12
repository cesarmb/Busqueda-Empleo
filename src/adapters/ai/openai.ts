// Proveedor ChatGPT por la Responses API con `fetch` (research R10): el CV como archivo en línea, salida con
// esquema JSON estricto y `store: false` para que OpenAI no guarde la respuesta (FR-017e).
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
}): RankingProvider & StudioWriter {
  /** Una llamada a `responses` con salida JSON estricta según `schema`: devuelve el texto o el error mapeado. */
  async function respond(
    apiKey: string,
    content: readonly Record<string, unknown>[],
    schema: { readonly name: string; readonly value: unknown },
    signal: AbortSignal,
  ): Promise<TextOutcome> {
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
          input: [{ role: "user", content }],
          text: { format: { type: "json_schema", name: schema.name, schema: schema.value, strict: true } },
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
      deps.report?.({
        provider: "openai",
        message: `respuesta incompleta: ${typeof reason === "string" ? reason : String(data.status)}`,
      });
      return { ok: false, error: reason === "content_filter" ? "refused" : "invalid_output" };
    }
    const parts = asArray(data.output)
      .filter((item) => item.type === "message")
      .flatMap((item) => asArray(item.content));
    if (parts.some((c) => c.type === "refusal")) return { ok: false, error: "refused" };
    const text = parts
      .filter((c) => c.type === "output_text")
      .map((c) => (typeof c.text === "string" ? c.text : ""))
      .join("");
    return { ok: true, text };
  }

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

    async rank({ apiKey }, request, signal) {
      const outcome = await respond(
        apiKey,
        [
          {
            type: "input_file",
            filename: "cv.pdf",
            file_data: `data:application/pdf;base64,${base64(request.cvPdf)}`,
          },
          { type: "input_text", text: request.instructions },
        ],
        { name: "rankings", value: PORTABLE_RANKING_SCHEMA },
        signal,
      );
      return outcome.ok
        ? toOutcome(outcome.text, request.vacancies, { provider: "openai", report: deps.report })
        : outcome;
    },

    async draftPost({ apiKey }, request, signal) {
      const outcome = await respond(
        apiKey,
        [{ type: "input_text", text: buildDraftInstructions(request) }],
        { name: "post_draft", value: POST_DRAFT_SCHEMA },
        signal,
      );
      return draftOutcome("openai", outcome, deps.report);
    },

    async nextQuestion({ apiKey }, request, signal) {
      const outcome = await respond(
        apiKey,
        [{ type: "input_text", text: buildInterviewInstructions(request) }],
        { name: "interview_question", value: INTERVIEW_SCHEMA },
        signal,
      );
      return interviewOutcome("openai", outcome, request.recentQuestions, deps.report);
    },

    async draftComments({ apiKey }, request, signal) {
      const outcome = await respond(
        apiKey,
        [{ type: "input_text", text: buildCommentsInstructions(request) }],
        { name: "post_comments", value: COMMENTS_SCHEMA },
        signal,
      );
      return commentsOutcome("openai", outcome, deps.report);
    },

    async draftReply({ apiKey }, request, signal) {
      const outcome = await respond(
        apiKey,
        [{ type: "input_text", text: buildReplyInstructions(request) }],
        { name: "comment_reply", value: REPLY_SCHEMA },
        signal,
      );
      return replyOutcome("openai", outcome, deps.report);
    },

    async classifyPeople({ apiKey }, request, signal) {
      const outcome = await respond(
        apiKey,
        [{ type: "input_text", text: buildClassifyInstructions(request) }],
        { name: "people_classes", value: CLASSIFY_SCHEMA },
        signal,
      );
      return classifyOutcome("openai", outcome, request, deps.report);
    },

    async scoreProfile({ apiKey }, request, signal) {
      const outcome = await respond(
        apiKey,
        [{ type: "input_text", text: buildProfileScoreInstructions(request) }],
        { name: "profile_score", value: PROFILE_SCORE_SCHEMA },
        signal,
      );
      return profileScoreOutcome("openai", outcome, deps.report);
    },

    async proposeProfile({ apiKey }, request, signal) {
      const outcome = await respond(
        apiKey,
        [{ type: "input_text", text: buildProfileProposalInstructions(request) }],
        { name: "profile_proposals", value: PROFILE_PROPOSAL_SCHEMA },
        signal,
      );
      return profileProposalOutcome("openai", outcome, request, deps.report);
    },
  };
}

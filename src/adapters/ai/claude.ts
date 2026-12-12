// Proveedor Claude con el SDK oficial (research R10): claude-opus-5-5, esfuerzo medio, salida estructurada,
// el CV como documento PDF en base64 dentro de la petición y respaldo del servidor ante rechazos.
// También escribe los borradores del estudio de LinkedIn (002, contracts/studio-writer.md), solo con texto.
import Anthropic from "@anthropic-ai/sdk";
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
import { validateRankingOutput } from "../../validation/ranking-output.js";
import {
  classifyOutcome,
  commentsOutcome,
  draftOutcome,
  interviewOutcome,
  PORTABLE_RANKING_SCHEMA,
  profileProposalOutcome,
  profileScoreOutcome,
  replyOutcome,
  type TextOutcome,
} from "./common.js";

export const CLAUDE_MODEL = "claude-opus-5-5";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MAX_TOKENS = 16_000;

interface ClaudeReply {
  readonly stop_reason: string | null;
  readonly content: readonly { readonly type: string; readonly text?: string }[];
}

/** Lo mínimo del cliente del SDK que usa el adaptador, para poder sustituirlo en las pruebas. */
export interface ClaudeClient {
  readonly beta: {
    readonly messages: {
      create(
        params: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming,
        options?: { signal?: AbortSignal },
      ): Promise<ClaudeReply>;
    };
  };
  readonly models: { list(params?: { limit?: number }): PromiseLike<unknown> };
}

function defaultClient(apiKey: string): ClaudeClient {
  return new Anthropic({ apiKey, maxRetries: 2 }) as unknown as ClaudeClient;
}

function detailOf(error: unknown): ProviderErrorDetail {
  if (error instanceof Anthropic.APIError) {
    const body = error.error as { error?: { type?: unknown } } | undefined;
    const type = typeof body?.error?.type === "string" ? body.error.type : undefined;
    return {
      provider: "anthropic",
      ...(error.status === undefined ? {} : { status: error.status }),
      ...(type === undefined ? {} : { type }),
      message: error.message,
    };
  }
  return { provider: "anthropic", message: error instanceof Error ? error.message : String(error) };
}

function mapError(error: unknown): RankingError {
  if (error instanceof Anthropic.APIConnectionError) return "unavailable";
  if (error instanceof Anthropic.APIError) {
    if (error.status === 401 || error.status === 403) return "invalid_key";
    if (error.status === 402) return "no_credit";
    if (error.status === 404) return "model_unavailable";
    // Anthropic avisa la falta de saldo con un 400 invalid_request_error, no con un 402.
    if (error.status === 400 && /credit balance is too low/i.test(error.message)) return "no_credit";
  }
  return "unavailable";
}

export function createClaudeProvider(
  makeClient: (apiKey: string) => ClaudeClient = defaultClient,
  /** Recibe el detalle técnico cuando la llamada falla, para dejarlo en el registro. */
  report: (detail: ProviderErrorDetail) => void = () => {},
): RankingProvider & StudioWriter {
  /** Una llamada con salida JSON según `schema`: devuelve el texto o el error mapeado. */
  async function ask(
    apiKey: string,
    content: Anthropic.Beta.Messages.BetaContentBlockParam[],
    schema: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<TextOutcome> {
    let reply: ClaudeReply;
    try {
      reply = await makeClient(apiKey).beta.messages.create(
        {
          model: CLAUDE_MODEL,
          max_tokens: MAX_TOKENS,
          betas: [FALLBACK_BETA],
          fallbacks: "default",
          output_config: { effort: "medium", format: { type: "json_schema", schema } },
          messages: [{ role: "user", content }],
        },
        { signal },
      );
    } catch (error) {
      report(detailOf(error));
      return { ok: false, error: mapError(error) };
    }
    if (reply.stop_reason === "refusal") {
      report({ provider: "anthropic", message: "stop_reason refusal" });
      return { ok: false, error: "refused" };
    }
    if (reply.stop_reason !== "end_turn") {
      report({ provider: "anthropic", message: `stop_reason ${reply.stop_reason ?? "null"}` });
      return { ok: false, error: "invalid_output" };
    }
    const text = reply.content
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("");
    return { ok: true, text };
  }

  return {
    id: "anthropic",

    async validateKey(apiKey) {
      try {
        await makeClient(apiKey).models.list({ limit: 1 });
        return true;
      } catch {
        return false;
      }
    },

    async rank({ apiKey }, request, signal) {
      const outcome = await ask(
        apiKey,
        [
          {
            type: "document",
            source: {
              type: "base64",
              media_type: "application/pdf",
              data: Buffer.from(request.cvPdf).toString("base64"),
            },
          },
          { type: "text", text: request.instructions },
        ],
        PORTABLE_RANKING_SCHEMA,
        signal,
      );
      if (!outcome.ok) return outcome;
      const validation = validateRankingOutput(outcome.text, request.vacancies);
      if (!validation.ok) {
        report({ provider: "anthropic", message: `salida inválida: ${validation.reason}` });
        return {
          ok: false,
          error: "invalid_output",
          ...(validation.partial === undefined ? {} : { partial: validation.partial }),
        };
      }
      return { ok: true, rankings: validation.rankings };
    },

    async draftPost({ apiKey }, request, signal) {
      const outcome = await ask(
        apiKey,
        [{ type: "text", text: buildDraftInstructions(request) }],
        POST_DRAFT_SCHEMA as unknown as Record<string, unknown>,
        signal,
      );
      return draftOutcome("anthropic", outcome, report);
    },

    async nextQuestion({ apiKey }, request, signal) {
      const outcome = await ask(
        apiKey,
        [{ type: "text", text: buildInterviewInstructions(request) }],
        INTERVIEW_SCHEMA as unknown as Record<string, unknown>,
        signal,
      );
      return interviewOutcome("anthropic", outcome, request.recentQuestions, report);
    },

    async draftComments({ apiKey }, request, signal) {
      const outcome = await ask(
        apiKey,
        [{ type: "text", text: buildCommentsInstructions(request) }],
        COMMENTS_SCHEMA as unknown as Record<string, unknown>,
        signal,
      );
      return commentsOutcome("anthropic", outcome, report);
    },

    async draftReply({ apiKey }, request, signal) {
      const outcome = await ask(
        apiKey,
        [{ type: "text", text: buildReplyInstructions(request) }],
        REPLY_SCHEMA as unknown as Record<string, unknown>,
        signal,
      );
      return replyOutcome("anthropic", outcome, report);
    },

    async classifyPeople({ apiKey }, request, signal) {
      const outcome = await ask(
        apiKey,
        [{ type: "text", text: buildClassifyInstructions(request) }],
        CLASSIFY_SCHEMA as unknown as Record<string, unknown>,
        signal,
      );
      return classifyOutcome("anthropic", outcome, request, report);
    },

    async scoreProfile({ apiKey }, request, signal) {
      const outcome = await ask(
        apiKey,
        [{ type: "text", text: buildProfileScoreInstructions(request) }],
        PROFILE_SCORE_SCHEMA as unknown as Record<string, unknown>,
        signal,
      );
      return profileScoreOutcome("anthropic", outcome, report);
    },

    async proposeProfile({ apiKey }, request, signal) {
      const outcome = await ask(
        apiKey,
        [{ type: "text", text: buildProfileProposalInstructions(request) }],
        PROFILE_PROPOSAL_SCHEMA as unknown as Record<string, unknown>,
        signal,
      );
      return profileProposalOutcome("anthropic", outcome, request, report);
    },
  };
}

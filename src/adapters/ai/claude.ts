// Proveedor Claude con el SDK oficial (research R10): claude-opus-5-5, esfuerzo medio, salida estructurada,
// el CV como documento PDF en base64 dentro de la petición y respaldo del servidor ante rechazos.
import Anthropic from "@anthropic-ai/sdk";
import type { RankingError, RankingProvider } from "../../domain/ranking-provider.js";
import { validateRankingOutput } from "../../validation/ranking-output.js";
import { PORTABLE_RANKING_SCHEMA } from "./common.js";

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

/** Detalle técnico de un error del proveedor, para el registro (nunca lleva la llave). */
export interface ProviderErrorDetail {
  readonly provider: "anthropic";
  readonly status?: number;
  readonly type?: string;
  readonly message: string;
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
    // Anthropic avisa la falta de saldo con un 400 invalid_request_error, no con un 402.
    if (error.status === 400 && /credit balance is too low/i.test(error.message)) return "no_credit";
  }
  return "unavailable";
}

export function createClaudeProvider(
  makeClient: (apiKey: string) => ClaudeClient = defaultClient,
  /** Recibe el detalle técnico cuando la llamada falla, para dejarlo en el registro. */
  report: (detail: ProviderErrorDetail) => void = () => {},
): RankingProvider {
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

    async rank(apiKey, request, signal) {
      let reply: ClaudeReply;
      try {
        reply = await makeClient(apiKey).beta.messages.create(
          {
            model: CLAUDE_MODEL,
            max_tokens: MAX_TOKENS,
            betas: [FALLBACK_BETA],
            fallbacks: "default",
            output_config: {
              effort: "medium",
              format: { type: "json_schema", schema: PORTABLE_RANKING_SCHEMA },
            },
            messages: [
              {
                role: "user",
                content: [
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
              },
            ],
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
      const validation = validateRankingOutput(text, request.vacancies);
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
  };
}

import type { HttpResponse } from "../../domain/ports.js";
import type { RankableVacancy } from "../../domain/ranking.js";
import { RANKING_SCHEMA } from "../../domain/ranking.js";
import type {
  AiProvider,
  ProviderErrorDetail,
  RankingError,
  RankingOutcome,
} from "../../domain/ranking-provider.js";
import {
  type AiCriterionScore,
  type ProfileProposal,
  validateProposals,
  validateScore,
} from "../../domain/studio/profile-review.js";
import type {
  ClassifiedPerson,
  ClassifyRequest,
  InterviewQuestion,
  PostDraft,
  ProfileProposalRequest,
  StudioOutcome,
} from "../../domain/studio/writer-port.js";
import { validateRankingOutput } from "../../validation/ranking-output.js";
import {
  type OutputValidation,
  validateClassified,
  validateComments,
  validateInterviewQuestion,
  validatePostDraft,
  validateReply,
} from "../../validation/studio-output.js";

/**
 * Esquema sin `minimum`/`maximum`: no todos los modos estrictos de los proveedores aceptan límites numéricos
 * y un 400 dejaría al proveedor inutilizable. El rango 0-100 lo exige igual `validateRankingOutput`.
 */
export const PORTABLE_RANKING_SCHEMA = {
  ...RANKING_SCHEMA,
  properties: {
    rankings: {
      ...RANKING_SCHEMA.properties.rankings,
      items: {
        ...RANKING_SCHEMA.properties.rankings.items,
        properties: { ...RANKING_SCHEMA.properties.rankings.items.properties, score: { type: "integer" } },
      },
    },
  },
} as const;

export function parseJson(text: string): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(text);
    return typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

export function asArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(asRecord) : [];
}

/**
 * Valida el ranking. Si no cumple y se pasa `report`, deja en el registro el motivo (nunca el texto, el CV ni las
 * vacantes), para saber por qué un proveedor devolvió un ranking inválido.
 */
export function toOutcome(
  text: string,
  vacancies: readonly RankableVacancy[],
  log?: {
    readonly provider: AiProvider;
    readonly report?: ((detail: ProviderErrorDetail) => void) | undefined;
  },
): RankingOutcome {
  const validation = validateRankingOutput(text, vacancies);
  if (validation.ok) return { ok: true, rankings: validation.rankings };
  log?.report?.({ provider: log.provider, message: `ranking inválido: ${validation.reason}` });
  return {
    ok: false,
    error: "invalid_output",
    ...(validation.partial === undefined ? {} : { partial: validation.partial }),
  };
}

export function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

/**
 * Detalle de una respuesta HTTP de error de ChatGPT, Gemini u OpenRouter para el registro: estado, tipo y mensaje.
 * OpenRouter trae el tipo en `metadata.error_type` y el código como número (004, FR-019).
 */
export function httpErrorDetail(provider: AiProvider, res: HttpResponse): ProviderErrorDetail {
  const error = asRecord(parseJson(res.body).error);
  const metaType = asRecord(error.metadata).error_type;
  const numericCode = typeof error.code === "number" ? String(error.code) : undefined;
  const type = [metaType, error.status, error.type, error.code, numericCode].find(
    (v) => typeof v === "string",
  ) as string | undefined;
  const message = typeof error.message === "string" ? error.message : res.body.slice(0, 300);
  return { provider, status: res.status, ...(type === undefined ? {} : { type }), message };
}

/** Detalle de un fallo de red (sin respuesta) para el registro. */
export function networkErrorDetail(provider: AiProvider, error: unknown): ProviderErrorDetail {
  return { provider, message: error instanceof Error ? error.message : String(error) };
}

/** Texto que devolvió el proveedor, o el error ya mapeado. Lo comparten el ranking y el estudio. */
export type TextOutcome =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly error: RankingError };

/** Valida una salida del estudio; si no cumple, deja el motivo en el registro (sin el contenido) y es invalid_output. */
function studioOutcome<T>(
  provider: AiProvider,
  outcome: TextOutcome,
  validate: (text: string) => OutputValidation<T>,
  report?: (detail: ProviderErrorDetail) => void,
): StudioOutcome<T> {
  if (!outcome.ok) return outcome;
  const validation = validate(outcome.text);
  if (validation.ok) return validation;
  report?.({ provider, message: `salida inválida del estudio: ${validation.reason}` });
  return { ok: false, error: "invalid_output" };
}

export function draftOutcome(
  provider: AiProvider,
  outcome: TextOutcome,
  report?: (detail: ProviderErrorDetail) => void,
): StudioOutcome<PostDraft> {
  return studioOutcome(provider, outcome, validatePostDraft, report);
}

export function interviewOutcome(
  provider: AiProvider,
  outcome: TextOutcome,
  recent: readonly string[],
  report?: (detail: ProviderErrorDetail) => void,
): StudioOutcome<InterviewQuestion> {
  return studioOutcome(provider, outcome, (text) => validateInterviewQuestion(text, recent), report);
}

export function commentsOutcome(
  provider: AiProvider,
  outcome: TextOutcome,
  report?: (detail: ProviderErrorDetail) => void,
): StudioOutcome<{ readonly comments: readonly string[] }> {
  return studioOutcome(provider, outcome, validateComments, report);
}

export function replyOutcome(
  provider: AiProvider,
  outcome: TextOutcome,
  report?: (detail: ProviderErrorDetail) => void,
): StudioOutcome<{ readonly reply: string }> {
  return studioOutcome(provider, outcome, validateReply, report);
}

export function classifyOutcome(
  provider: AiProvider,
  outcome: TextOutcome,
  request: ClassifyRequest,
  report?: (detail: ProviderErrorDetail) => void,
): StudioOutcome<{ readonly people: readonly ClassifiedPerson[] }> {
  const requested = new Set(request.people.map((p) => p.id));
  return studioOutcome(provider, outcome, (text) => validateClassified(text, requested), report);
}

/** 006: la calificación del perfil, validada entera con `validateScore` (FR-008). */
export function profileScoreOutcome(
  provider: AiProvider,
  outcome: TextOutcome,
  report?: (detail: ProviderErrorDetail) => void,
): StudioOutcome<{ readonly criteria: readonly AiCriterionScore[] }> {
  return studioOutcome(
    provider,
    outcome,
    (text) => {
      const v = validateScore(text);
      return v.ok ? { ok: true, value: { criteria: v.value } } : v;
    },
    report,
  );
}

/** 006: las propuestas del perfil, validadas contra las secciones que se pidieron. */
export function profileProposalOutcome(
  provider: AiProvider,
  outcome: TextOutcome,
  request: ProfileProposalRequest,
  report?: (detail: ProviderErrorDetail) => void,
): StudioOutcome<{ readonly proposals: readonly ProfileProposal[] }> {
  return studioOutcome(
    provider,
    outcome,
    (text) => {
      const v = validateProposals(text, request.sections);
      return v.ok ? { ok: true, value: { proposals: v.value } } : v;
    },
    report,
  );
}

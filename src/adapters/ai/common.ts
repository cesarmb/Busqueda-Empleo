import type { HttpResponse } from "../../domain/ports.js";
import type { RankableVacancy } from "../../domain/ranking.js";
import { RANKING_SCHEMA } from "../../domain/ranking.js";
import type { AiProvider, ProviderErrorDetail, RankingOutcome } from "../../domain/ranking-provider.js";
import { validateRankingOutput } from "../../validation/ranking-output.js";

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

export function toOutcome(text: string, vacancies: readonly RankableVacancy[]): RankingOutcome {
  const validation = validateRankingOutput(text, vacancies);
  if (validation.ok) return { ok: true, rankings: validation.rankings };
  return {
    ok: false,
    error: "invalid_output",
    ...(validation.partial === undefined ? {} : { partial: validation.partial }),
  };
}

export function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

/** Detalle de una respuesta HTTP de error de ChatGPT o Gemini para el registro: estado, tipo y mensaje. */
export function httpErrorDetail(provider: AiProvider, res: HttpResponse): ProviderErrorDetail {
  const error = asRecord(parseJson(res.body).error);
  const type = [error.status, error.type, error.code].find((v) => typeof v === "string") as
    | string
    | undefined;
  const message = typeof error.message === "string" ? error.message : res.body.slice(0, 300);
  return { provider, status: res.status, ...(type === undefined ? {} : { type }), message };
}

/** Detalle de un fallo de red (sin respuesta) para el registro. */
export function networkErrorDetail(provider: AiProvider, error: unknown): ProviderErrorDetail {
  return { provider, message: error instanceof Error ? error.message : String(error) };
}

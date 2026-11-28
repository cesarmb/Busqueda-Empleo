// Puerto común de los proveedores de IA (contracts/external-services.md).
import type { RankableVacancy, Ranking } from "./ranking.js";

export type AiProvider = "anthropic" | "openai" | "gemini";

export const AI_PROVIDERS: readonly AiProvider[] = ["anthropic", "openai", "gemini"];

export const AI_PROVIDER_NAMES: Readonly<Record<AiProvider, string>> = {
  anthropic: "Claude (Anthropic)",
  openai: "ChatGPT (OpenAI)",
  gemini: "Gemini (Google)",
};

export interface RankingRequest {
  readonly cvPdf: Uint8Array;
  /** Criterios y vacantes del lote, ya armados por `buildRankingInstructions`. */
  readonly instructions: string;
  readonly vacancies: readonly RankableVacancy[];
}

export type RankingError =
  | "invalid_key"
  | "no_credit"
  | "refused"
  | "unavailable"
  | "invalid_output"
  /** El proveedor ya no ofrece el modelo configurado en el sitio (404): lo arregla el administrador. */
  | "model_unavailable";

export type RankingOutcome =
  | { readonly ok: true; readonly rankings: readonly Ranking[] }
  | {
      readonly ok: false;
      readonly error: RankingError;
      /** Con `invalid_output` por vacantes faltantes: las que sí llegaron bien. */
      readonly partial?: readonly Ranking[];
    };

/** Detalle técnico de un error del proveedor, para el registro (nunca lleva la llave). */
export interface ProviderErrorDetail {
  readonly provider: AiProvider;
  readonly status?: number;
  readonly type?: string;
  readonly message: string;
}

export interface RankingProvider {
  readonly id: AiProvider;
  /** Llamada barata de solo lectura para validar la llave al conectarla. */
  validateKey(apiKey: string): Promise<boolean>;
  rank(apiKey: string, request: RankingRequest, signal: AbortSignal): Promise<RankingOutcome>;
}

export function isAiProvider(value: string): value is AiProvider {
  return (AI_PROVIDERS as readonly string[]).includes(value);
}

/** Mensaje legible para la búsqueda que quedó sin ranking (FR-029). */
export function rankingErrorMessage(provider: AiProvider, error: RankingError): string {
  const name = AI_PROVIDER_NAMES[provider];
  switch (error) {
    case "invalid_key":
      return `${name} rechazó tu llave de API. Vuelve a conectarla en Conectar y recalcula el ranking.`;
    case "no_credit":
      return `Tu cuenta de ${name} no tiene saldo o cuota disponible. Revisa tu cuenta y recalcula el ranking.`;
    case "refused":
      return `${name} se negó a calcular el ranking de esta búsqueda.`;
    case "unavailable":
      return `${name} no respondió. Intenta recalcular el ranking en unos minutos.`;
    case "model_unavailable":
      return `${name} ya no ofrece el modelo que usa el sitio. Avisa al administrador para que lo actualice.`;
    case "invalid_output":
      return `${name} devolvió un ranking incompleto o inválido. Intenta recalcularlo.`;
  }
}

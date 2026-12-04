// Contrato común de los adaptadores de portal (specs/001-job-search-portal/contracts/portal-adapter.md).
import type { WindowDays } from "../../domain/filters.js";
import type { Clock, HttpClient } from "../../domain/ports.js";
import type { PortalId, VacancyModality } from "../../domain/vacancy.js";

export interface PortalQuery {
  readonly topic: string;
  readonly windowDays: WindowDays;
  readonly modalities: ReadonlyArray<"onsite" | "hybrid" | "remote">;
  readonly location: string;
}

export interface PortalContext {
  readonly http: HttpClient;
  readonly clock: Clock;
  readonly connection?: { readonly apifyToken: string };
  readonly signal: AbortSignal;
  readonly onProgress: (found: number) => void;
}

export interface RawVacancy {
  readonly title: string;
  readonly company: string;
  readonly link: string;
  readonly location: string;
  readonly modality: VacancyModality;
  readonly salary: string | null;
  readonly publishedOn: string;
  readonly publishedApprox: boolean;
  readonly description: string | null;
  readonly applicants: number | null;
  /** 005: solo Google Empleos (data-model). */
  readonly via?: string | null;
  readonly fallbackLink?: string | null;
}

export type PortalError =
  | { readonly kind: "blocked" }
  | { readonly kind: "rate_limited" }
  | { readonly kind: "changed" }
  | { readonly kind: "connection" }
  /** El servicio rechazó la credencial del usuario (FR-029): la conexión pasa a "caducada". */
  | { readonly kind: "expired" }
  /** La cuenta de Apify del usuario llegó a su límite del mes; el token sigue siendo válido. */
  | { readonly kind: "quota" }
  | { readonly kind: "timeout" }
  | { readonly kind: "unknown"; readonly message: string };

export type PortalOutcome =
  | { readonly ok: true; readonly vacancies: ReadonlyArray<RawVacancy> }
  | { readonly ok: false; readonly error: PortalError; readonly partial: ReadonlyArray<RawVacancy> };

export interface PortalAdapter {
  readonly id: PortalId;
  search(query: PortalQuery, ctx: PortalContext): Promise<PortalOutcome>;
}

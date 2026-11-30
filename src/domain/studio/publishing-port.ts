// Puerto del servicio de publicación (003, contracts/publishing-and-reading.md). Lo implementa el adaptador de
// Publora; las rutas solo lo llaman tras la confirmación explícita de la persona (constitución 1.1.0).

export type PublishingError =
  | { readonly error: "invalid_key" }
  | { readonly error: "account_missing" }
  | { readonly error: "limit_reached"; readonly limit?: number; readonly used?: number }
  | { readonly error: "horizon"; readonly maxDate?: string }
  | { readonly error: "not_editable" }
  | { readonly error: "not_found" }
  | { readonly error: "too_long" }
  /** El plan de Publora no da esta función (por ejemplo, estadísticas). */
  | { readonly error: "not_supported" }
  | { readonly error: "rate_limited"; readonly retryAfter?: number }
  | { readonly error: "unavailable" };

export type PublishingOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | ({ readonly ok: false } & PublishingError);

export interface PublishingAccount {
  readonly platformId: string;
  readonly name: string;
  readonly tokenStatus: string;
}

export interface PostStatus {
  readonly state: "draft" | "scheduled" | "published" | "failed";
  readonly postUrn: string | null;
  readonly permalink: string | null;
  readonly publishedAt: string | null;
  readonly reason: string | null;
}

export interface PostMetrics {
  readonly impressions: number | null;
  readonly membersReached: number | null;
  readonly reactions: number | null;
  readonly comments: number | null;
  readonly reshares: number | null;
}

export interface ScheduleRequest {
  readonly platformId: string;
  readonly content: string;
  /** ISO en UTC; nunca se publica al momento (FR-006). */
  readonly scheduledAtUtc: string;
  readonly idempotencyKey: string;
}

export interface CommentRequest {
  readonly platformId: string;
  readonly postUrn: string;
  readonly message: string;
  /** URN del comentario de primer nivel al que se responde. */
  readonly parentCommentUrn?: string;
}

export interface PublishingService {
  accounts(apiKey: string, signal: AbortSignal): Promise<PublishingOutcome<PublishingAccount[]>>;
  schedule(
    apiKey: string,
    request: ScheduleRequest,
    signal: AbortSignal,
  ): Promise<PublishingOutcome<{ postGroupId: string }>>;
  reschedule(
    apiKey: string,
    postGroupId: string,
    scheduledAtUtc: string,
    signal: AbortSignal,
  ): Promise<PublishingOutcome<null>>;
  status(apiKey: string, postGroupId: string, signal: AbortSignal): Promise<PublishingOutcome<PostStatus>>;
  /** Lee el estado antes de borrar: nunca borra un post que ya salió (research R4). */
  cancel(
    apiKey: string,
    postGroupId: string,
    signal: AbortSignal,
  ): Promise<PublishingOutcome<"cancelled" | "already_published">>;
  comment(
    apiKey: string,
    request: CommentRequest,
    signal: AbortSignal,
  ): Promise<PublishingOutcome<{ commentUrn: string }>>;
  statistics(
    apiKey: string,
    platformId: string,
    postUrn: string,
    signal: AbortSignal,
  ): Promise<PublishingOutcome<PostMetrics>>;
}

/** Máximo de caracteres de un comentario de LinkedIn tras convertir las menciones. */
export const MAX_COMMENT = 1250;

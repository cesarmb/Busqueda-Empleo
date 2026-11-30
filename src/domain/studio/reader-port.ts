// Puerto de lectura de LinkedIn (003, contracts/publishing-and-reading.md). Lo implementa el adaptador de Apify con
// el token de la persona; cada lectura cuesta y solo corre tras confirmarla (FR-026).

export type ReaderError = "expired" | "failed" | "unavailable" | "not_found";

export type ReaderOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ReaderError };

export interface ReadPost {
  readonly text: string;
  readonly authorName: string;
  readonly postUrn: string;
  readonly reactions: number | null;
  readonly comments: number | null;
  readonly reshares: number | null;
}

export interface RecentPost {
  readonly postUrl: string;
  readonly postUrn: string;
  readonly text: string;
  readonly postedAt: string | null;
}

export interface ReadComment {
  readonly commentUrn: string;
  readonly authorName: string;
  readonly authorHeadline: string;
  readonly authorUrl: string | null;
  readonly text: string;
  readonly commentedAt: string;
  /** El hilo ya tiene respuestas. */
  readonly hasReplies: boolean;
}

export interface ReadEngager {
  readonly name: string;
  readonly headline: string;
  readonly company: string | null;
  readonly profileUrl: string | null;
  readonly kind: "liker" | "commenter" | "both";
}

export interface LinkedInReader {
  post(token: string, postUrl: string, signal: AbortSignal): Promise<ReaderOutcome<ReadPost>>;
  recentPosts(
    token: string,
    profileUrl: string,
    max: number,
    signal: AbortSignal,
  ): Promise<ReaderOutcome<RecentPost[]>>;
  comments(
    token: string,
    postUrn: string,
    max: number,
    signal: AbortSignal,
  ): Promise<ReaderOutcome<ReadComment[]>>;
  /** Una corrida por tipo (reacciones y comentarios), hasta `max` cada una; quien hizo las dos queda en "both". */
  engagers(
    token: string,
    postUrl: string,
    max: number,
    signal: AbortSignal,
  ): Promise<ReaderOutcome<ReadEngager[]>>;
}

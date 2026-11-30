// Entidades del estudio de LinkedIn (002, data-model.md).

export type StudioLanguage = "es" | "en";

/** Perfil de voz: cómo escribe la persona (FR-005). */
export interface Voice {
  readonly whoIAm: string;
  readonly audience: string;
  readonly tone: string;
  readonly wordsIUse: readonly string[];
  readonly wordsIAvoid: readonly string[];
  readonly topics: readonly string[];
}

export type StoryTopic = "role" | "number" | "turning_point" | "lesson" | "position" | "other";

export interface StoryInput {
  readonly topic: StoryTopic;
  readonly question: string;
  readonly answer: string;
}

/** Historia del Story Bank (FR-007, FR-008). */
export interface Story extends StoryInput {
  readonly id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type DayPlan =
  | { readonly mode: "engage" }
  | {
      readonly mode: "post";
      readonly pillar: string;
      readonly formulaId: string;
      readonly time: string;
      readonly language: StudioLanguage;
      readonly topic: string;
    };

export type AccountGroup = "reach" | "peer" | "buyer";

export interface TargetAccount {
  readonly group: AccountGroup;
  readonly name: string;
  readonly url: string | null;
}

/** Plan de una semana: 7 días de lunes a domingo y las cuentas para interactuar (FR-009, FR-010). */
export interface WeekPlan {
  readonly days: readonly DayPlan[];
  readonly accounts: readonly TargetAccount[];
}

export type DraftStatus = "plan" | "draft" | "quality" | "approved" | "published" | "measured";

export interface DraftContent {
  readonly idea: string;
  readonly hooks: readonly string[];
  readonly chosenHook: number | null;
  readonly text: string;
  /** Datos del borrador sin respaldo en la idea, la voz ni las historias (FR-016). */
  readonly unsupported: readonly string[];
}

export interface DraftScores {
  readonly burstiness: number;
  readonly specificity: number;
  readonly slop: number;
  readonly fingerprint: number;
  readonly voice: number;
}

export interface DraftInput {
  readonly weekStart: string;
  readonly dayIndex: number | null;
  readonly status: DraftStatus;
  readonly language: StudioLanguage;
  readonly formulaId: string | null;
  readonly content: DraftContent;
}

/** Borrador: una tarjeta del tablero (FR-003, FR-019, FR-025a). */
export interface Draft extends DraftInput {
  readonly id: string;
  readonly userId: string;
  readonly scoreTotal: number | null;
  readonly scores: DraftScores | null;
  readonly approvedAt: string | null;
  readonly exceptionReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type DraftPatch = Partial<{
  readonly status: DraftStatus;
  readonly language: StudioLanguage;
  readonly formulaId: string | null;
  readonly dayIndex: number | null;
  readonly content: DraftContent;
  readonly scoreTotal: number | null;
  readonly scores: DraftScores | null;
  readonly approvedAt: string | null;
  readonly exceptionReason: string | null;
}>;

// ---------- 003: publicar, comunidad, métricas y quién interactuó (data-model.md) ----------

export interface StudioSettings {
  /** La cuenta de LinkedIn conectada en Publora que usa el estudio (`linkedin-…`). */
  readonly publoraPlatformId: string | null;
  readonly publoraAccountName: string | null;
  /** Meta semanal de interacciones, 1–100 (FR-016). */
  readonly weeklyGoal: number;
}

export type ScheduleStatus = "scheduled" | "unconfirmed" | "published" | "failed" | "cancelled";

export interface Schedule {
  readonly id: string;
  readonly userId: string;
  readonly draftId: string;
  readonly postGroupId: string;
  /** ISO en UTC. */
  readonly scheduledAt: string;
  readonly status: ScheduleStatus;
  readonly idempotencyKey: string;
  readonly postedUrn: string | null;
  readonly permalink: string | null;
  readonly publishedAt: string | null;
  readonly lastCheckedAt: string | null;
  readonly lastError: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type SchedulePatch = Partial<
  Pick<
    Schedule,
    "status" | "scheduledAt" | "postedUrn" | "permalink" | "publishedAt" | "lastCheckedAt" | "lastError"
  >
>;

export type InteractionKind = "comment" | "reply";
export type InteractionStatus = "draft" | "published" | "done_manual" | "failed";

export interface InteractionContent {
  /** Texto ajeno al que se responde (post o comentario), ≤ 3,000. */
  readonly sourceText: string;
  /** Las propuestas de la IA, de 1 a 3. */
  readonly options: readonly string[];
  /** El texto elegido y editado, ≤ 1,250. */
  readonly text: string;
}

export interface InteractionInput {
  readonly weekStart: string;
  readonly kind: InteractionKind;
  readonly targetUrn: string;
  readonly parentCommentUrn: string | null;
  /** Cuenta del plan relacionada (0–9). */
  readonly accountIndex: number | null;
  readonly content: InteractionContent;
}

export interface Interaction extends InteractionInput {
  readonly id: string;
  readonly userId: string;
  readonly scoreTotal: number | null;
  readonly exceptionReason: string | null;
  readonly status: InteractionStatus;
  readonly publishedUrn: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type InteractionPatch = Partial<
  Pick<Interaction, "content" | "scoreTotal" | "exceptionReason" | "status" | "publishedUrn" | "weekStart">
>;

export interface ReceivedCommentInput {
  readonly commentUrn: string;
  readonly authorName: string;
  readonly authorHeadline: string;
  readonly authorUrl: string | null;
  readonly text: string;
  readonly commentedAt: string;
  readonly replied: boolean;
}

export interface ReceivedComment extends ReceivedCommentInput {
  readonly id: string;
  readonly draftId: string;
  readonly fetchedAt: string;
}

export type MetricsSource = "publora" | "apify";

export interface MetricsInput {
  readonly source: MetricsSource;
  readonly impressions: number | null;
  readonly membersReached: number | null;
  readonly reactions: number | null;
  readonly comments: number | null;
  readonly reshares: number | null;
}

export interface MetricsReading extends MetricsInput {
  readonly id: string;
  readonly draftId: string;
  readonly readAt: string;
}

export type EngagerClass = "peer" | "recruiter" | "buyer" | "other" | "unknown";
export type ClassSource = "rules" | "ai" | "user";

export interface EngagerInput {
  readonly name: string;
  readonly headline: string;
  readonly company: string | null;
  readonly profileUrl: string | null;
  readonly kind: "liker" | "commenter" | "both";
  readonly class: EngagerClass;
  readonly classReason: string;
  readonly classSource: ClassSource;
}

export interface Engager extends EngagerInput {
  readonly id: string;
  readonly draftId: string;
  readonly fetchedAt: string;
}

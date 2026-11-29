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

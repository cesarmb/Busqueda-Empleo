// Tablero de la semana (002, historia 3, data-model.md): columnas, transiciones válidas, tarjetas atrasadas y las
// tarjetas que salen de los días del plan.
import type { Draft, DraftContent, DraftInput, DraftPatch, DraftStatus, WeekPlan } from "./types.js";
import { addDays } from "./week.js";

export const BOARD_COLUMNS: readonly { readonly status: DraftStatus; readonly name: string }[] = [
  { status: "plan", name: "Plan" },
  { status: "draft", name: "Borrador" },
  { status: "quality", name: "Calidad" },
  { status: "approved", name: "Aprobado" },
  { status: "published", name: "Publicado" },
  { status: "measured", name: "Medido" },
];

const MOVES: Readonly<Record<DraftStatus, readonly DraftStatus[]>> = {
  plan: ["draft"],
  draft: ["quality"],
  quality: ["approved", "draft"],
  // Editar un aprobado lo regresa a Calidad.
  approved: ["published", "quality"],
  published: ["measured", "quality"],
  measured: ["quality"],
};

export function canMove(from: DraftStatus, to: DraftStatus): boolean {
  return MOVES[from].includes(to);
}

/** Una tarjeta en Plan o Borrador cuyo día ya pasó (hoy en hora de México, AAAA-MM-DD). */
export function isOverdue(draft: Draft, today: string): boolean {
  if (draft.dayIndex === null || (draft.status !== "plan" && draft.status !== "draft")) return false;
  return addDays(draft.weekStart, draft.dayIndex) < today;
}

export interface PlanSync {
  readonly create: readonly DraftInput[];
  readonly update: readonly { readonly id: string; readonly patch: DraftPatch }[];
  readonly remove: readonly string[];
}

const EMPTY_CONTENT: DraftContent = { idea: "", hooks: [], chosenHook: null, text: "", unsupported: [] };

/**
 * Qué hacer con las tarjetas al guardar el plan (FR-012): un día con post sin tarjeta crea una en Plan; si la tarjeta
 * sigue en Plan, toma los cambios del día; si el día pasa a solo interactuar, se borra solo si seguía en Plan. Las que
 * ya avanzaron no se tocan.
 */
export function syncPlanCards(plan: WeekPlan, cards: readonly Draft[], weekStart: string): PlanSync {
  const create: DraftInput[] = [];
  const update: { id: string; patch: DraftPatch }[] = [];
  const remove: string[] = [];
  plan.days.forEach((day, dayIndex) => {
    const card = cards.find((c) => c.dayIndex === dayIndex);
    if (day.mode === "engage") {
      if (card?.status === "plan") remove.push(card.id);
      return;
    }
    if (card === undefined) {
      create.push({
        weekStart,
        dayIndex,
        status: "plan",
        language: day.language,
        formulaId: day.formulaId,
        content: { ...EMPTY_CONTENT, idea: day.topic },
      });
    } else if (card.status === "plan") {
      update.push({
        id: card.id,
        patch: {
          formulaId: day.formulaId,
          language: day.language,
          content: { ...card.content, idea: day.topic },
        },
      });
    }
  });
  return { create, update, remove };
}

// 002, historia 3 y data-model.md: columnas del tablero, tarjetas atrasadas y tarjetas que salen del plan.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BOARD_COLUMNS, canMove, isOverdue, syncPlanCards } from "../../../../src/domain/studio/board.js";
import type { DayPlan, Draft, WeekPlan } from "../../../../src/domain/studio/types.js";

const engage: DayPlan = { mode: "engage" };
const post = (formulaId: string, topic: string, language: "es" | "en" = "es"): DayPlan => ({
  mode: "post",
  pillar: "Prueba",
  formulaId,
  time: "08:15",
  language,
  topic,
});
const plan = (days: DayPlan[]): WeekPlan => ({ days, accounts: [] });

function draft(over: Partial<Draft>): Draft {
  return {
    id: "d",
    userId: "u",
    weekStart: "2026-11-30",
    dayIndex: null,
    status: "plan",
    language: "es",
    formulaId: null,
    content: { idea: "", hooks: [], chosenHook: null, text: "", unsupported: [] },
    scoreTotal: null,
    scores: null,
    approvedAt: null,
    exceptionReason: null,
    createdAt: "",
    updatedAt: "",
    ...over,
  };
}

describe("tablero de la semana", () => {
  it("tiene las 6 columnas en orden", () => {
    assert.deepEqual(
      BOARD_COLUMNS.map((c) => c.name),
      ["Plan", "Borrador", "Calidad", "Aprobado", "Publicado", "Medido"],
    );
  });

  it("solo permite las transiciones del modelo de datos", () => {
    for (const [from, to] of [
      ["plan", "draft"],
      ["draft", "quality"],
      ["quality", "approved"],
      ["approved", "published"],
      ["published", "measured"],
      ["approved", "quality"],
    ] as const)
      assert.equal(canMove(from, to), true, `${from} → ${to}`);
    for (const [from, to] of [
      ["plan", "approved"],
      ["draft", "published"],
      ["quality", "measured"],
      ["measured", "plan"],
    ] as const)
      assert.equal(canMove(from, to), false, `${from} → ${to}`);
  });

  it("una tarjeta del plan o en borrador cuyo día ya pasó está atrasada", () => {
    assert.equal(isOverdue(draft({ dayIndex: 1, status: "plan" }), "2026-12-02"), true, "el martes ya pasó");
    assert.equal(isOverdue(draft({ dayIndex: 1, status: "draft" }), "2026-12-01"), false, "es hoy");
    assert.equal(isOverdue(draft({ dayIndex: 1, status: "approved" }), "2026-12-09"), false, "ya aprobada");
    assert.equal(isOverdue(draft({ dayIndex: null, status: "draft" }), "2026-12-30"), false, "sin día");
  });
});

describe("tarjetas que salen del plan", () => {
  it("cada día con post sin tarjeta crea una en Plan con su fórmula, idioma y tema", () => {
    const days = [
      post("F4", "Dejé de aplicar a ciegas"),
      engage,
      post("F10", "Against blind applying", "en"),
    ];
    const sync = syncPlanCards(plan([...days, engage, engage, engage, engage]), [], "2026-11-30");
    assert.deepEqual(
      sync.create.map((c) => [c.dayIndex, c.status, c.formulaId, c.language, c.content.idea]),
      [
        [0, "plan", "F4", "es", "Dejé de aplicar a ciegas"],
        [2, "plan", "F10", "en", "Against blind applying"],
      ],
    );
    assert.deepEqual(sync.update, []);
    assert.deepEqual(sync.remove, []);
  });

  it("si cambia el día, la tarjeta que sigue en Plan se actualiza; la que ya avanzó no se toca", () => {
    const cards = [
      draft({ id: "a", dayIndex: 0, status: "plan", formulaId: "F4" }),
      draft({ id: "b", dayIndex: 2, status: "quality", formulaId: "F10" }),
    ];
    const days = [post("F7", "Nuevo tema"), engage, post("F1", "Otro"), engage, engage, engage, engage];
    const sync = syncPlanCards(plan(days), cards, "2026-11-30");
    assert.deepEqual(sync.create, []);
    assert.deepEqual(sync.update, [
      {
        id: "a",
        patch: { formulaId: "F7", language: "es", content: { ...cards[0]?.content, idea: "Nuevo tema" } },
      },
    ]);
    assert.deepEqual(sync.remove, []);
  });

  it("si un día pasa a solo interactuar, su tarjeta se borra solo si sigue en Plan", () => {
    const cards = [
      draft({ id: "a", dayIndex: 0, status: "plan" }),
      draft({ id: "b", dayIndex: 1, status: "draft" }),
    ];
    const sync = syncPlanCards(plan(Array.from({ length: 7 }, () => engage)), cards, "2026-11-30");
    assert.deepEqual(sync.remove, ["a"]);
  });
});

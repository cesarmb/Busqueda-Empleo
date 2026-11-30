// 003, FR-004 y FR-006: la fecha y hora propuestas salen del plan (hora de México); sin día, el siguiente día hábil
// a las 09:00. Nunca se programa al momento: al menos 10 minutos en el futuro.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MIN_LEAD_MINUTES,
  mexicoLocal,
  mexicoToUtc,
  proposeSchedule,
  scheduleLabel,
  validateScheduleTime,
} from "../../../../src/domain/studio/schedule.js";
import type { DayPlan, WeekPlan } from "../../../../src/domain/studio/types.js";

const engage: DayPlan = { mode: "engage" };
const plan: WeekPlan = {
  days: [
    engage,
    { mode: "post", pillar: "Prueba", formulaId: "F4", time: "08:15", language: "es", topic: "Tema" },
    engage,
    engage,
    engage,
    engage,
    engage,
  ],
  accounts: [],
};
// Domingo 29 de noviembre de 2026, 12:00 en México (18:00 UTC).
const SUNDAY_NOON = new Date("2026-11-29T18:00:00.000Z");

describe("hora de México", () => {
  it("convierte a UTC y de vuelta (México no cambia de horario desde 2022)", () => {
    assert.equal(mexicoToUtc("2026-12-01", "08:15"), "2026-12-01T14:15:00.000Z");
    assert.equal(mexicoToUtc("2026-07-01", "23:30"), "2026-07-02T05:30:00.000Z");
    assert.deepEqual(mexicoLocal("2026-12-01T14:15:00.000Z"), { date: "2026-12-01", time: "08:15" });
  });

  it("nombra el día y la hora para la tarjeta", () => {
    assert.equal(scheduleLabel("2026-12-01T14:15:00.000Z"), "mar 1 dic, 08:15");
  });
});

describe("propuesta de fecha y hora", () => {
  it("una tarjeta del plan propone su día y su hora", () => {
    assert.deepEqual(proposeSchedule({ weekStart: "2026-11-30", dayIndex: 1 }, plan, SUNDAY_NOON), {
      date: "2026-12-01",
      time: "08:15",
      source: "plan",
    });
  });

  it("sin día en el plan, el siguiente día hábil a las 09:00", () => {
    assert.deepEqual(proposeSchedule({ weekStart: "2026-11-30", dayIndex: null }, plan, SUNDAY_NOON), {
      date: "2026-11-30",
      time: "09:00",
      source: "default",
    });
    const friday = new Date("2026-12-04T18:00:00.000Z");
    assert.equal(
      proposeSchedule({ weekStart: "2026-11-30", dayIndex: null }, undefined, friday).date,
      "2026-12-07",
    );
  });

  it("si el día del plan ya pasó o es un día de solo interactuar, propone el siguiente día hábil", () => {
    const wednesday = new Date("2026-12-02T18:00:00.000Z");
    assert.deepEqual(proposeSchedule({ weekStart: "2026-11-30", dayIndex: 1 }, plan, wednesday), {
      date: "2026-12-03",
      time: "09:00",
      source: "default",
    });
    assert.equal(
      proposeSchedule({ weekStart: "2026-11-30", dayIndex: 2 }, plan, SUNDAY_NOON).source,
      "default",
    );
  });
});

describe("validar la hora elegida", () => {
  it(`acepta una hora al menos ${MIN_LEAD_MINUTES} minutos en el futuro y la devuelve en UTC`, () => {
    assert.deepEqual(validateScheduleTime("2026-11-29", "12:10", SUNDAY_NOON), {
      ok: true,
      utcIso: "2026-11-29T18:10:00.000Z",
    });
  });

  it("rechaza menos de 10 minutos, el pasado y formatos inválidos", () => {
    for (const [date, time] of [
      ["2026-11-29", "12:09"],
      ["2026-11-28", "09:00"],
      ["2026-11-31", "09:00"],
      ["2026-12-01", "25:00"],
      ["01/12/2026", "09:00"],
      ["2026-12-01", "9"],
    ] as const) {
      const out = validateScheduleTime(date, time, SUNDAY_NOON);
      assert.equal(out.ok, false, `${date} ${time}`);
    }
    const soon = validateScheduleTime("2026-11-29", "12:05", SUNDAY_NOON);
    assert.match(soon.ok ? "" : soon.message, /10 minutos/);
  });
});

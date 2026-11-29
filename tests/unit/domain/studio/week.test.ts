// 002: la semana del estudio va de lunes a domingo en hora de México.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shiftWeek, weekEnd, weekOf } from "../../../../src/domain/studio/week.js";

describe("semana del estudio", () => {
  it("el lunes de la semana en hora de México", () => {
    assert.equal(weekOf(new Date("2026-12-02T18:00:00Z")), "2026-11-30", "miércoles");
    assert.equal(weekOf(new Date("2026-11-30T06:00:00Z")), "2026-11-30", "lunes a medianoche en México");
    assert.equal(weekOf(new Date("2026-11-30T05:59:59Z")), "2026-11-23", "todavía domingo en México");
    assert.equal(weekOf(new Date("2026-12-07T03:00:00Z")), "2026-11-30", "domingo en la noche en México");
  });

  it("cruza meses y años", () => {
    assert.equal(weekOf(new Date("2027-01-01T18:00:00Z")), "2026-12-28");
    assert.equal(weekEnd("2026-12-28"), "2027-01-03");
  });

  it("semana anterior y siguiente", () => {
    assert.equal(shiftWeek("2026-11-30", 1), "2026-12-07");
    assert.equal(shiftWeek("2026-11-30", -1), "2026-11-23");
  });
});

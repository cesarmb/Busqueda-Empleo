import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { meetsSalaryFloor } from "../../../src/domain/salary.js";

describe("piso salarial", () => {
  it("sin piso o sin sueldo publicado, la vacante se conserva", () => {
    assert.equal(meetsSalaryFloor("$10,000 Mensual", null), true);
    assert.equal(meetsSalaryFloor(null, 40_000), true);
    assert.equal(meetsSalaryFloor("A convenir", 40_000), true);
  });

  it("compara el máximo del rango mensual en pesos", () => {
    assert.equal(meetsSalaryFloor("$ 32,000 - $ 37,000 Mensual", 40_000), false);
    assert.equal(meetsSalaryFloor("$80,000 a 90,000 MXN (Bruto)", 85_000), true);
    assert.equal(meetsSalaryFloor("$40,000.00 Mensual", 40_000), true);
  });

  it("no descarta sueldos en dólares, anuales o por hora porque no son comparables", () => {
    assert.equal(meetsSalaryFloor("$4250 USD", 40_000), true);
    assert.equal(meetsSalaryFloor("$300,000 anual", 40_000), true);
    assert.equal(meetsSalaryFloor("$200 por hora", 40_000), true);
  });
});

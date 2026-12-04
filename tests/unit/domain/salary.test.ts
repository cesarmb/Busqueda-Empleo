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

  it("no descarta sueldos en dólares o por hora porque no son comparables", () => {
    assert.equal(meetsSalaryFloor("$4250 USD", 40_000), true);
    assert.equal(meetsSalaryFloor("$200 por hora", 40_000), true);
    assert.equal(meetsSalaryFloor("De $20 a $35 por hora", 40_000), true);
    assert.equal(
      meetsSalaryFloor("USD 90,000 por año", 40_000),
      true,
      "anual en dólares sigue sin compararse",
    );
  });

  it("005: un sueldo anual en pesos se pasa a mensual (Google Empleos), con k de miles y M de millones", () => {
    assert.equal(meetsSalaryFloor("De $600 k a $900 k por año", 70_000), true, "900 k / 12 = 75,000");
    assert.equal(meetsSalaryFloor("De $600 k a $900 k por año", 80_000), false);
    assert.equal(meetsSalaryFloor("De $1.1 M a $2.2 M por año", 150_000), true, "2.2 M / 12 ≈ 183,333");
    assert.equal(meetsSalaryFloor("De $1,041,305 a $1,388,407 por año", 120_000), false, "≈ 115,700 al mes");
    assert.equal(meetsSalaryFloor("$300,000 anual", 40_000), false, "25,000 al mes");
    assert.equal(meetsSalaryFloor("$300,000 al año", 20_000), true);
  });
});

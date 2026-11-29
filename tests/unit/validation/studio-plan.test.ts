// 002, FR-009 y FR-010: validación del formulario del plan semanal.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsePlanForm } from "../../../src/validation/studio-plan.js";

function form(fields: Record<string, string>): { get(name: string): string | null } {
  const all: Record<string, string> = {};
  for (let i = 0; i < 7; i += 1) all[`day${i}_mode`] = "engage";
  Object.assign(all, fields);
  return { get: (name) => all[name] ?? null };
}

const postDay = {
  day1_mode: "post",
  day1_pillar: "Prueba",
  day1_formula: "F4",
  day1_time: "08:15",
  day1_language: "es",
  day1_topic: "Dejé de aplicar a ciegas",
};

describe("formulario del plan semanal", () => {
  it("convierte los 7 días y las cuentas en un plan", () => {
    const result = parsePlanForm(
      form({
        ...postDay,
        acc0_group: "reach",
        acc0_name: "Ana López",
        acc0_url: "https://www.linkedin.com/in/ana",
        acc5_group: "peer",
        acc5_name: "Luis",
        acc5_url: "",
      }),
    );
    assert.ok(result.ok, result.ok ? "" : result.message);
    if (!result.ok) return;
    assert.equal(result.value.days.length, 7);
    assert.deepEqual(result.value.days[1], {
      mode: "post",
      pillar: "Prueba",
      formulaId: "F4",
      time: "08:15",
      language: "es",
      topic: "Dejé de aplicar a ciegas",
    });
    assert.deepEqual(result.value.days[0], { mode: "engage" });
    assert.deepEqual(result.value.accounts, [
      { group: "reach", name: "Ana López", url: "https://www.linkedin.com/in/ana" },
      { group: "peer", name: "Luis", url: null },
    ]);
  });

  it("un día con post necesita pilar, fórmula F1–F21, hora HH:MM e idioma", () => {
    for (const [field, value] of [
      ["day1_pillar", ""],
      ["day1_pillar", "x".repeat(41)],
      ["day1_formula", "F22"],
      ["day1_time", "25:00"],
      ["day1_time", "8"],
      ["day1_language", "fr"],
      ["day1_topic", "x".repeat(201)],
    ] as const) {
      assert.equal(
        parsePlanForm(form({ ...postDay, [field]: value })).ok,
        false,
        `${field}=${value.slice(0, 10)}`,
      );
    }
  });

  it("como máximo 5 cuentas de alcance, 3 colegas y 2 posibles clientes o reclutadores", () => {
    const reach: Record<string, string> = {};
    for (let i = 0; i < 6; i += 1)
      Object.assign(reach, { [`acc${i}_group`]: "reach", [`acc${i}_name`]: `R${i}` });
    const result = parsePlanForm(form(reach));
    assert.equal(result.ok, false);
    assert.match(result.ok ? "" : result.message, /5/);
  });

  it("los enlaces solo pueden ser https", () => {
    const bad = form({ acc0_group: "reach", acc0_name: "Ana", acc0_url: "javascript:alert(1)" });
    assert.equal(parsePlanForm(bad).ok, false);
    const http = form({ acc0_group: "reach", acc0_name: "Ana", acc0_url: "http://inseguro.com" });
    assert.equal(parsePlanForm(http).ok, false);
  });
});

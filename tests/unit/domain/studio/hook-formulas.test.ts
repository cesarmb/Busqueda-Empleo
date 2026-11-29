// 002, FR-013: 21 fórmulas de gancho, con su propósito, plantilla, ejemplos en español e inglés y trampa.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { formulaById, HOOK_FORMULAS } from "../../../../src/domain/studio/hook-formulas.js";

describe("fórmulas de gancho", () => {
  it("son 21, de F1 a F21, sin repetir", () => {
    assert.deepEqual(
      HOOK_FORMULAS.map((f) => f.id),
      Array.from({ length: 21 }, (_, i) => `F${i + 1}`),
    );
  });

  it("cada una trae nombre, propósito, plantilla, ejemplos en español e inglés, trampa y objetivo", () => {
    for (const f of HOOK_FORMULAS) {
      for (const field of ["name", "purpose", "template", "exampleEs", "exampleEn", "trap"] as const) {
        assert.ok(f[field].trim().length >= 10, `${f.id}.${field}`);
      }
      assert.ok(["comments", "reposts", "likes", "saves"].includes(f.goal), `${f.id}.goal`);
      assert.doesNotMatch(f.exampleEs + f.exampleEn, /—/, `${f.id}: los ejemplos no usan raya larga`);
    }
  });

  it("los nombres se muestran en español", () => {
    assert.equal(formulaById("F4")?.name, "Confesión con fecha");
    assert.equal(formulaById("F21")?.name, "Evidencia de proyecto");
    assert.equal(formulaById("F99"), undefined);
  });

  it("el archivo cita la licencia MIT y al autor de linkedin-marketing (constitución 1.1.0)", () => {
    const source = readFileSync("src/domain/studio/hook-formulas.ts", "utf8");
    assert.match(source, /linkedin-marketing/);
    assert.match(source, /MIT/);
    assert.match(source, /Sergey Bulaev/);
  });
});

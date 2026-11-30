// 003: formularios de Comunidad.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseAccountIndex,
  parseGoal,
  parseInteractionText,
  parseSourceText,
} from "../../../src/validation/studio-community.js";

describe("formularios de Comunidad", () => {
  it("texto ajeno de 1 a 3,000 y comentario de 1 a 1,250, recortados", () => {
    assert.deepEqual(parseSourceText("  Hola\r\nmundo "), { ok: true, value: "Hola\nmundo" });
    assert.equal(parseSourceText(" ").ok, false);
    assert.equal(parseSourceText("x".repeat(3001)).ok, false);
    assert.deepEqual(parseInteractionText(" Bien "), { ok: true, value: "Bien" });
    assert.equal(parseInteractionText(null).ok, false);
    assert.equal(parseInteractionText("x".repeat(1251)).ok, false);
  });

  it("meta de 1 a 100 y cuenta de 0 a 9", () => {
    assert.deepEqual(parseGoal("20"), { ok: true, value: 20 });
    for (const bad of ["0", "101", "2.5", "veinte", "", "-3"]) assert.equal(parseGoal(bad).ok, false, bad);
    assert.equal(parseAccountIndex("3"), 3);
    assert.equal(parseAccountIndex("10"), null);
    assert.equal(parseAccountIndex(undefined), null);
  });
});

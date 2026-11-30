// 004, research R5 y FR-005: el identificador del modelo de OpenRouter que escribe la persona en Conectar.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateOpenRouterModel } from "../../../src/validation/openrouter.js";

describe("identificador de modelo de OpenRouter", () => {
  it("acepta autor/modelo y autor/modelo:variante", () => {
    assert.deepEqual(validateOpenRouterModel("acme/lector-1"), { ok: true, model: "acme/lector-1" });
    assert.deepEqual(validateOpenRouterModel("google/gemini-3.8-pro:nitro"), {
      ok: true,
      model: "google/gemini-3.8-pro:nitro",
    });
    assert.deepEqual(validateOpenRouterModel("meta_llama/llama-5.1_70b"), {
      ok: true,
      model: "meta_llama/llama-5.1_70b",
    });
  });

  it("quita los espacios de los extremos y pasa a minúsculas", () => {
    assert.deepEqual(validateOpenRouterModel("  Acme/Lector-1 \n"), { ok: true, model: "acme/lector-1" });
  });

  it("rechaza los modelos gratuitos, también escritos con mayúsculas", () => {
    assert.deepEqual(validateOpenRouterModel("acme/lector-1:free"), { ok: false, error: "free" });
    assert.deepEqual(validateOpenRouterModel("Acme/Lector-1:FREE"), { ok: false, error: "free" });
  });

  it("rechaza lo que no tiene la forma autor/modelo", () => {
    for (const bad of [
      "",
      "   ",
      "lector-1",
      "acme/",
      "/lector-1",
      "acme/lector/1",
      "acme/lector 1",
      "acme/lector-1:",
      "acme/lector-1:a:b",
      "acme/léctor",
      "acme/lector?x=1",
      `acme/${"x".repeat(100)}`,
    ]) {
      assert.deepEqual(validateOpenRouterModel(bad), { ok: false, error: "format" }, JSON.stringify(bad));
    }
  });
});

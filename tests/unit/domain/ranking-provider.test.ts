import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { rankingErrorMessage } from "../../../src/domain/ranking-provider.js";

describe("mensajes de error del ranking", () => {
  it("si el proveedor ya no ofrece el modelo, lo dice claro y pide avisar al administrador", () => {
    const message = rankingErrorMessage("gemini", "model_unavailable");
    assert.match(message, /Gemini \(Google\) ya no ofrece el modelo/);
    assert.match(message, /administrador/);
    assert.doesNotMatch(message, /no respondió/);
  });
});

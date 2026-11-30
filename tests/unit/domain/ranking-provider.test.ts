import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AI_PROVIDER_NAMES,
  AI_PROVIDERS,
  isAiProvider,
  providerList,
  rankingErrorMessage,
} from "../../../src/domain/ranking-provider.js";

describe("mensajes de error del ranking", () => {
  it("si el proveedor ya no ofrece el modelo, lo dice claro y pide avisar al administrador", () => {
    const message = rankingErrorMessage("gemini", "model_unavailable");
    assert.match(message, /Gemini \(Google\) ya no ofrece el modelo/);
    assert.match(message, /administrador/);
    assert.doesNotMatch(message, /no respondió/);
  });

  it("004 FR-014: con OpenRouter el modelo lo eligió la persona, así que lo cambia ella en Conectar", () => {
    const message = rankingErrorMessage("openrouter", "model_unavailable");
    assert.match(message, /OpenRouter/);
    assert.match(message, /Conectar/);
    assert.doesNotMatch(message, /administrador/);
  });
});

describe("004: OpenRouter en la lista de proveedores", () => {
  it("es el cuarto proveedor, con su nombre", () => {
    assert.deepEqual(AI_PROVIDERS, ["anthropic", "openai", "gemini", "openrouter"]);
    assert.equal(AI_PROVIDER_NAMES.openrouter, "OpenRouter");
    assert.equal(isAiProvider("openrouter"), true);
    assert.equal(isAiProvider("mistral"), false);
  });

  it("providerList arma los nombres desde la lista (FR-016)", () => {
    assert.equal(providerList(), "Claude (Anthropic), ChatGPT (OpenAI), Gemini (Google) u OpenRouter");
  });
});

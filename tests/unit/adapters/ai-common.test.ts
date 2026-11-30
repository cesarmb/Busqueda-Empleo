// 004 FR-019: el detalle de un error del proveedor que queda en el registro. OpenRouter manda `error.code` como número y
// el tipo en `error.metadata.error_type`; ChatGPT y Gemini lo mandan como texto.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { httpErrorDetail } from "../../../src/adapters/ai/common.js";
import { response } from "../../helpers/fakes.js";
import { fixtureText } from "../../helpers/fixture.js";

describe("detalle de errores HTTP de los proveedores para el registro", () => {
  it("OpenRouter: toma el error_type de metadata antes que el código numérico", () => {
    assert.deepEqual(httpErrorDetail("openrouter", response(402, fixtureText("openrouter/error-402.json"))), {
      provider: "openrouter",
      status: 402,
      type: "payment_required",
      message: "Insufficient credits",
    });
  });

  it("OpenRouter sin metadata: usa el código numérico como tipo", () => {
    assert.deepEqual(httpErrorDetail("openrouter", response(401, fixtureText("openrouter/error-401.json"))), {
      provider: "openrouter",
      status: 401,
      type: "401",
      message: "No auth credentials found",
    });
  });

  it("ChatGPT y Gemini siguen igual: tipo de texto", () => {
    const body = JSON.stringify({ error: { code: "insufficient_quota", message: "Sin cuota" } });
    assert.deepEqual(httpErrorDetail("openai", response(429, body)), {
      provider: "openai",
      status: 429,
      type: "insufficient_quota",
      message: "Sin cuota",
    });
  });
});

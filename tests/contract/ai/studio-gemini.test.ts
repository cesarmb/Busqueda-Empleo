// 002, contracts/studio-writer.md: Gemini escribe borradores del estudio con salida JSON validada.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createGeminiProvider } from "../../../src/adapters/ai/gemini.js";
import { POST_DRAFT_SCHEMA } from "../../../src/domain/studio/writer-port.js";
import { FakeHttpClient, response } from "../../helpers/fakes.js";
import { DRAFT_REQUEST, IDEA, VALID_DRAFT } from "./studio-fixtures.js";

const URL_GENERATE = "https://generativelanguage.googleapis.com/v1beta/models/modelo-config:generateContent";
const reply = (text: string, finishReason = "STOP") =>
  JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason }] });

function draft(http: FakeHttpClient, report?: (d: unknown) => void) {
  return createGeminiProvider({ http, model: "modelo-config", ...(report ? { report } : {}) }).draftPost(
    "AIza-usuario",
    DRAFT_REQUEST,
    new AbortController().signal,
  );
}

describe("Gemini en el estudio", () => {
  it("manda las instrucciones como texto, pide el esquema del borrador y devuelve ganchos y cuerpo", async () => {
    const http = new FakeHttpClient().on(URL_GENERATE, response(200, reply(VALID_DRAFT)));
    const outcome = await draft(http);
    assert.equal(outcome.ok, true);
    assert.equal(outcome.ok ? outcome.value.hooks.length : 0, 3);
    const req = http.requests[0];
    assert.equal(req?.headers?.["x-goog-api-key"], "AIza-usuario");
    const body = JSON.parse(req?.body ?? "{}");
    const text: string = body.contents[0].parts[0].text;
    assert.ok(text.includes(IDEA), "lleva la idea");
    assert.ok(text.includes("Confesión con fecha"), "lleva la fórmula");
    assert.ok(text.includes("Bajé el despliegue de 45 a 6 minutos"), "lleva las historias");
    assert.deepEqual(body.generationConfig.responseJsonSchema, POST_DRAFT_SCHEMA);
    assert.equal(body.contents[0].parts.length, 1, "no manda el CV");
  });

  it("una salida inválida es invalid_output y los errores se mapean como en el ranking", async () => {
    const bad = new FakeHttpClient().on(URL_GENERATE, response(200, reply('{"hooks":[]}')));
    assert.deepEqual(await draft(bad), { ok: false, error: "invalid_output" });
    const cases: [number, string, string][] = [
      [403, '{"error":{"code":403,"status":"PERMISSION_DENIED"}}', "invalid_key"],
      [429, '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}', "no_credit"],
      [503, '{"error":{"code":503,"status":"UNAVAILABLE"}}', "unavailable"],
    ];
    for (const [status, body, error] of cases) {
      const http = new FakeHttpClient().on(URL_GENERATE, response(status, body));
      assert.deepEqual(await draft(http), { ok: false, error }, `${status}`);
    }
  });

  it("el detalle del error para el registro no lleva la llave ni lo que escribió la persona", async () => {
    const reports: unknown[] = [];
    const http = new FakeHttpClient().on(URL_GENERATE, response(200, reply('{"hooks":[]}')));
    await draft(http, (d) => reports.push(d));
    const logged = JSON.stringify(reports);
    assert.doesNotMatch(logged, /AIza-usuario/);
    assert.doesNotMatch(logged, /aplicar a ciegas/);
  });
});

// 006, contracts/studio-writer-profile.md: Gemini califica el perfil con salida JSON con esquema y validada.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createGeminiProvider } from "../../../src/adapters/ai/gemini.js";
import type { ProviderErrorDetail } from "../../../src/domain/ranking-provider.js";
import { PROFILE_PROPOSAL_SCHEMA, PROFILE_SCORE_SCHEMA } from "../../../src/domain/studio/writer-port.js";
import { FakeHttpClient, response } from "../../helpers/fakes.js";
import {
  EXTRA_ID_SCORE,
  NO_PROPOSALS,
  OUT_OF_RANGE_SCORE,
  PROFILE,
  PROFILE_SECRET,
  PROPOSAL_REQUEST,
  SCORE_REQUEST,
  VALID_PROPOSALS,
  VALID_SCORE,
} from "./profile-fixtures.js";

const URL_GENERATE = "https://generativelanguage.googleapis.com/v1beta/models/modelo-config:generateContent";
const reply = (text: string) =>
  JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] });
const signal = () => new AbortController().signal;

function setup(status: number, body: string) {
  const http = new FakeHttpClient().on(URL_GENERATE, response(status, body));
  const reports: ProviderErrorDetail[] = [];
  const p = createGeminiProvider({ http, model: "modelo-config", report: (d) => reports.push(d) });
  return { http, p, reports };
}

describe("Gemini califica el perfil", () => {
  it("manda el perfil delimitado con el esquema y devuelve los 9 criterios", async () => {
    const { http, p } = setup(200, reply(VALID_SCORE));
    const out = await p.scoreProfile({ apiKey: "AIza" }, SCORE_REQUEST, signal());
    assert.equal(out.ok ? out.value.criteria.length : 0, 9);
    const body = JSON.parse(http.requests[0]?.body ?? "{}");
    assert.deepEqual(body.generationConfig.responseJsonSchema, PROFILE_SCORE_SCHEMA);
    const text = String(body.contents[0].parts[0].text);
    assert.match(text, /<<<PERFIL\n/);
    assert.ok(text.includes(PROFILE.headline));
  });

  it("un id de más o puntos fuera de rango son invalid_output, sin el texto en el registro", async () => {
    for (const bad of [EXTRA_ID_SCORE, OUT_OF_RANGE_SCORE]) {
      const { p, reports } = setup(200, reply(bad));
      assert.deepEqual(await p.scoreProfile({ apiKey: "AIza" }, SCORE_REQUEST, signal()), {
        ok: false,
        error: "invalid_output",
      });
      assert.ok(!JSON.stringify(reports).includes(PROFILE_SECRET));
    }
  });

  it("una llave rechazada es invalid_key", async () => {
    const { p } = setup(401, JSON.stringify({ error: { status: "UNAUTHENTICATED", message: "bad" } }));
    assert.deepEqual(await p.scoreProfile({ apiKey: "AIza" }, SCORE_REQUEST, signal()), {
      ok: false,
      error: "invalid_key",
    });
  });
});

describe("Gemini propone cambios al perfil", () => {
  it("manda las secciones delimitadas con el esquema y devuelve las propuestas validadas", async () => {
    const { http, p } = setup(200, reply(VALID_PROPOSALS));
    const out = await p.proposeProfile({ apiKey: "AIza" }, PROPOSAL_REQUEST, signal());
    assert.equal(out.ok ? out.value.proposals.length : 0, 4);
    const body = JSON.parse(http.requests[0]?.body ?? "{}");
    assert.deepEqual(body.generationConfig.responseJsonSchema, PROFILE_PROPOSAL_SCHEMA);
    assert.match(String(body.contents[0].parts[0].text), /<<<PERFIL\n/);
  });

  it("sin propuestas es invalid_output, sin el texto en el registro; 401 es invalid_key", async () => {
    const { p, reports } = setup(200, reply(NO_PROPOSALS));
    assert.deepEqual(await p.proposeProfile({ apiKey: "AIza" }, PROPOSAL_REQUEST, signal()), {
      ok: false,
      error: "invalid_output",
    });
    assert.ok(!JSON.stringify(reports).includes(PROFILE_SECRET));
    const denied = setup(401, JSON.stringify({ error: { status: "UNAUTHENTICATED", message: "bad" } }));
    assert.deepEqual(await denied.p.proposeProfile({ apiKey: "AIza" }, PROPOSAL_REQUEST, signal()), {
      ok: false,
      error: "invalid_key",
    });
  });
});

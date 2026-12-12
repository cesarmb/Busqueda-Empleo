// 006, contracts/studio-writer-profile.md: ChatGPT califica el perfil con salida JSON estricta y validada.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createOpenAiProvider } from "../../../src/adapters/ai/openai.js";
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

const URL_RESPONSES = "https://api.openai.com/v1/responses";
const reply = (text: string) =>
  JSON.stringify({
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text }] }],
  });
const signal = () => new AbortController().signal;

function setup(status: number, body: string) {
  const http = new FakeHttpClient().on(URL_RESPONSES, response(status, body));
  const reports: ProviderErrorDetail[] = [];
  const p = createOpenAiProvider({ http, model: "modelo-config", report: (d) => reports.push(d) });
  return { http, p, reports };
}

describe("ChatGPT califica el perfil", () => {
  it("manda el perfil delimitado con el esquema estricto y devuelve los 9 criterios", async () => {
    const { http, p } = setup(200, reply(VALID_SCORE));
    const out = await p.scoreProfile({ apiKey: "sk" }, SCORE_REQUEST, signal());
    assert.equal(out.ok ? out.value.criteria.length : 0, 9);
    const body = JSON.parse(http.requests[0]?.body ?? "{}");
    assert.equal(body.store, false);
    assert.deepEqual(body.text.format, {
      type: "json_schema",
      name: "profile_score",
      schema: PROFILE_SCORE_SCHEMA,
      strict: true,
    });
    const text = String(body.input[0].content[0].text);
    assert.match(text, /<<<PERFIL\n/);
    assert.ok(text.includes(PROFILE.headline));
  });

  it("un id de más o puntos fuera de rango son invalid_output, sin el texto en el registro", async () => {
    for (const bad of [EXTRA_ID_SCORE, OUT_OF_RANGE_SCORE]) {
      const { p, reports } = setup(200, reply(bad));
      assert.deepEqual(await p.scoreProfile({ apiKey: "sk" }, SCORE_REQUEST, signal()), {
        ok: false,
        error: "invalid_output",
      });
      assert.ok(!JSON.stringify(reports).includes(PROFILE_SECRET));
    }
  });

  it("una llave rechazada es invalid_key", async () => {
    const { p } = setup(401, JSON.stringify({ error: { message: "bad key" } }));
    assert.deepEqual(await p.scoreProfile({ apiKey: "sk" }, SCORE_REQUEST, signal()), {
      ok: false,
      error: "invalid_key",
    });
  });
});

describe("ChatGPT propone cambios al perfil", () => {
  it("manda las secciones delimitadas con el esquema estricto y devuelve las propuestas validadas", async () => {
    const { http, p } = setup(200, reply(VALID_PROPOSALS));
    const out = await p.proposeProfile({ apiKey: "sk" }, PROPOSAL_REQUEST, signal());
    assert.equal(out.ok ? out.value.proposals.length : 0, 4);
    const body = JSON.parse(http.requests[0]?.body ?? "{}");
    assert.deepEqual(body.text.format, {
      type: "json_schema",
      name: "profile_proposals",
      schema: PROFILE_PROPOSAL_SCHEMA,
      strict: true,
    });
    assert.match(String(body.input[0].content[0].text), /<<<PERFIL\n/);
  });

  it("sin propuestas es invalid_output, sin el texto en el registro; 401 es invalid_key", async () => {
    const { p, reports } = setup(200, reply(NO_PROPOSALS));
    assert.deepEqual(await p.proposeProfile({ apiKey: "sk" }, PROPOSAL_REQUEST, signal()), {
      ok: false,
      error: "invalid_output",
    });
    assert.ok(!JSON.stringify(reports).includes(PROFILE_SECRET));
    const denied = setup(401, JSON.stringify({ error: { message: "bad key" } }));
    assert.deepEqual(await denied.p.proposeProfile({ apiKey: "sk" }, PROPOSAL_REQUEST, signal()), {
      ok: false,
      error: "invalid_key",
    });
  });
});

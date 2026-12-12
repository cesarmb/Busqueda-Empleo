// 006, contracts/studio-writer-profile.md: OpenRouter califica el perfil con privacidad y esquema estrictos.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createOpenRouterProvider } from "../../../src/adapters/ai/openrouter.js";
import type { HttpResponse } from "../../../src/domain/ports.js";
import type { AiCredential, ProviderErrorDetail } from "../../../src/domain/ranking-provider.js";
import { PROFILE_PROPOSAL_SCHEMA, PROFILE_SCORE_SCHEMA } from "../../../src/domain/studio/writer-port.js";
import { FakeClock, FakeHttpClient, response } from "../../helpers/fakes.js";
import { fixtureText } from "../../helpers/fixture.js";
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

const BASE = "https://openrouter.ai/api/v1";
const CHAT = `${BASE}/chat/completions`;
const CREDENTIAL: AiCredential = { apiKey: "sk-or-v1-usuario", model: "acme/lector-1" };
const signal = () => new AbortController().signal;
const completion = (content: string) =>
  response(200, JSON.stringify({ id: "gen", choices: [{ finish_reason: "stop", message: { content } }] }));

function setup(answer: HttpResponse) {
  const http = new FakeHttpClient()
    .on(`${BASE}/endpoints/zdr`, response(200, fixtureText("openrouter/zdr.json")))
    .on(`${BASE}/models/acme/lector-1/endpoints`, response(200, fixtureText("openrouter/endpoints-ok.json")))
    .on(CHAT, answer);
  const reports: ProviderErrorDetail[] = [];
  const p = createOpenRouterProvider({
    http,
    clock: new FakeClock(),
    siteUrl: "https://empleo.example/",
    report: (d) => reports.push(d),
  });
  const body = () => JSON.parse(http.requests.find((r) => r.url === CHAT)?.body ?? "{}");
  return { p, body, reports };
}

describe("OpenRouter califica el perfil", () => {
  it("manda el perfil delimitado con esquema estricto y privacidad, y devuelve los 9 criterios", async () => {
    const { p, body } = setup(completion(VALID_SCORE));
    const out = await p.scoreProfile(CREDENTIAL, SCORE_REQUEST, signal());
    assert.equal(out.ok ? out.value.criteria.length : 0, 9);
    const b = body();
    assert.deepEqual(b.response_format, {
      type: "json_schema",
      json_schema: { name: "profile_score", strict: true, schema: PROFILE_SCORE_SCHEMA },
    });
    assert.equal(b.provider.zdr, true);
    assert.equal(b.plugins, undefined);
    const text = String(b.messages[0].content[0].text);
    assert.match(text, /<<<PERFIL\n/);
    assert.ok(text.includes(PROFILE.headline));
  });

  it("un id de más o puntos fuera de rango son invalid_output, sin el texto en el registro", async () => {
    for (const bad of [EXTRA_ID_SCORE, OUT_OF_RANGE_SCORE]) {
      const { p, reports } = setup(completion(bad));
      assert.deepEqual(await p.scoreProfile(CREDENTIAL, SCORE_REQUEST, signal()), {
        ok: false,
        error: "invalid_output",
      });
      assert.ok(!JSON.stringify(reports).includes(PROFILE_SECRET));
    }
  });

  it("una llave rechazada es invalid_key", async () => {
    const { p } = setup(response(401, JSON.stringify({ error: { code: 401, message: "bad" } })));
    assert.deepEqual(await p.scoreProfile(CREDENTIAL, SCORE_REQUEST, signal()), {
      ok: false,
      error: "invalid_key",
    });
  });
});

describe("OpenRouter propone cambios al perfil", () => {
  it("manda las secciones delimitadas con esquema estricto y privacidad, y devuelve las propuestas", async () => {
    const { p, body } = setup(completion(VALID_PROPOSALS));
    const out = await p.proposeProfile(CREDENTIAL, PROPOSAL_REQUEST, signal());
    assert.equal(out.ok ? out.value.proposals.length : 0, 4);
    const b = body();
    assert.deepEqual(b.response_format, {
      type: "json_schema",
      json_schema: { name: "profile_proposals", strict: true, schema: PROFILE_PROPOSAL_SCHEMA },
    });
    assert.equal(b.provider.zdr, true);
    assert.match(String(b.messages[0].content[0].text), /<<<PERFIL\n/);
  });

  it("sin propuestas es invalid_output, sin el texto en el registro; 401 es invalid_key", async () => {
    const { p, reports } = setup(completion(NO_PROPOSALS));
    assert.deepEqual(await p.proposeProfile(CREDENTIAL, PROPOSAL_REQUEST, signal()), {
      ok: false,
      error: "invalid_output",
    });
    assert.ok(!JSON.stringify(reports).includes(PROFILE_SECRET));
    const denied = setup(response(401, JSON.stringify({ error: { code: 401, message: "bad" } })));
    assert.deepEqual(await denied.p.proposeProfile(CREDENTIAL, PROPOSAL_REQUEST, signal()), {
      ok: false,
      error: "invalid_key",
    });
  });
});

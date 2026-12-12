// 006, contracts/studio-writer-profile.md: Claude califica el perfil con salida JSON estricta y validada.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { type ClaudeClient, createClaudeProvider } from "../../../src/adapters/ai/claude.js";
import type { ProviderErrorDetail } from "../../../src/domain/ranking-provider.js";
import { PROFILE_PROPOSAL_SCHEMA, PROFILE_SCORE_SCHEMA } from "../../../src/domain/studio/writer-port.js";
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

type Message = Awaited<ReturnType<ClaudeClient["beta"]["messages"]["create"]>>;
const message = (text: string) =>
  ({ stop_reason: "end_turn", content: [{ type: "text", text }] }) as unknown as Message;

function provider(reply: () => Message) {
  const calls: Record<string, unknown>[] = [];
  const reports: ProviderErrorDetail[] = [];
  const p = createClaudeProvider(
    () => ({
      beta: {
        messages: {
          async create(params) {
            calls.push(params as unknown as Record<string, unknown>);
            return reply();
          },
        },
      },
      models: { list: async () => ({}) },
    }),
    (d) => reports.push(d),
  );
  return { p, calls, reports };
}

const signal = () => new AbortController().signal;

describe("Claude califica el perfil", () => {
  it("manda el perfil delimitado con el esquema y devuelve los 9 criterios", async () => {
    const { p, calls } = provider(() => message(VALID_SCORE));
    const out = await p.scoreProfile({ apiKey: "k" }, SCORE_REQUEST, signal());
    assert.equal(out.ok ? out.value.criteria.length : 0, 9);
    const params = calls[0] ?? {};
    assert.deepEqual(params.output_config, {
      effort: "medium",
      format: { type: "json_schema", schema: PROFILE_SCORE_SCHEMA },
    });
    const [msg] = params.messages as { content: { text?: string }[] }[];
    const text = String(msg?.content[0]?.text);
    assert.match(text, /<<<PERFIL\n/);
    assert.ok(text.includes(PROFILE.headline));
  });

  it("un id de más o puntos fuera de rango son invalid_output, sin el texto en el registro", async () => {
    for (const bad of [EXTRA_ID_SCORE, OUT_OF_RANGE_SCORE]) {
      const { p, reports } = provider(() => message(bad));
      assert.deepEqual(await p.scoreProfile({ apiKey: "k" }, SCORE_REQUEST, signal()), {
        ok: false,
        error: "invalid_output",
      });
      assert.ok(reports.length > 0);
      assert.ok(!JSON.stringify(reports).includes(PROFILE_SECRET));
    }
  });

  it("una llave rechazada es invalid_key", async () => {
    const { p } = provider(() => {
      throw new Anthropic.AuthenticationError(401, {}, "bad key", new Headers());
    });
    assert.deepEqual(await p.scoreProfile({ apiKey: "k" }, SCORE_REQUEST, signal()), {
      ok: false,
      error: "invalid_key",
    });
  });
});

describe("Claude propone cambios al perfil", () => {
  it("manda las secciones delimitadas con el esquema y devuelve las propuestas validadas", async () => {
    const { p, calls } = provider(() => message(VALID_PROPOSALS));
    const out = await p.proposeProfile({ apiKey: "k" }, PROPOSAL_REQUEST, signal());
    assert.deepEqual(out.ok ? out.value.proposals.map((x) => x.section) : [], [
      "headline",
      "about",
      "experience_1",
      "skills",
    ]);
    const params = calls[0] ?? {};
    assert.deepEqual((params.output_config as { format: unknown }).format, {
      type: "json_schema",
      schema: PROFILE_PROPOSAL_SCHEMA,
    });
    const [msg] = params.messages as { content: { text?: string }[] }[];
    assert.match(String(msg?.content[0]?.text), /<<<PERFIL\n/);
  });

  it("sin propuestas es invalid_output, sin el texto en el registro; 401 es invalid_key", async () => {
    const { p, reports } = provider(() => message(NO_PROPOSALS));
    assert.deepEqual(await p.proposeProfile({ apiKey: "k" }, PROPOSAL_REQUEST, signal()), {
      ok: false,
      error: "invalid_output",
    });
    assert.ok(!JSON.stringify(reports).includes(PROFILE_SECRET));
    const denied = provider(() => {
      throw new Anthropic.AuthenticationError(401, {}, "bad key", new Headers());
    });
    assert.deepEqual(await denied.p.proposeProfile({ apiKey: "k" }, PROPOSAL_REQUEST, signal()), {
      ok: false,
      error: "invalid_key",
    });
  });
});

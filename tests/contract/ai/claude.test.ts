import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { type ClaudeClient, createClaudeProvider } from "../../../src/adapters/ai/claude.js";
import { RANKING_SCHEMA } from "../../../src/domain/ranking.js";
import type { RankingRequest } from "../../../src/domain/ranking-provider.js";

const REQUEST: RankingRequest = {
  cvPdf: new TextEncoder().encode("%PDF-1.7 cv"),
  instructions: "Criterios y vacantes",
  vacancies: [
    {
      id: "v1",
      title: "Java",
      company: "Acme",
      modality: "Remoto",
      location: "México",
      salary: null,
      publishedOn: "2026-11-20",
      english: "No verificado",
      applicants: null,
      description: "Spring Boot",
    },
  ],
};

type Message = Awaited<ReturnType<ClaudeClient["beta"]["messages"]["create"]>>;

function fakeClient(reply: () => Message | Promise<Message>) {
  const calls: { params: Record<string, unknown>; options: unknown }[] = [];
  const keys: string[] = [];
  const client: ClaudeClient = {
    beta: {
      messages: {
        async create(params, options) {
          calls.push({ params: params as unknown as Record<string, unknown>, options });
          return reply();
        },
      },
    },
    models: {
      async list() {
        return { data: [] };
      },
    },
  };
  const provider = createClaudeProvider((key) => {
    keys.push(key);
    return client;
  });
  return { provider, calls, keys };
}

function message(text: string, stop: string | null = "end_turn"): Message {
  return { stop_reason: stop, content: [{ type: "text", text }] } as unknown as Message;
}

const VALID = JSON.stringify({
  rankings: [{ vacancyId: "v1", score: 80, why: "Java", source: "description" }],
});

function headers() {
  return new Headers();
}

describe("proveedor Claude", () => {
  it("usa claude-opus-5-5 con esfuerzo medio, salida con esquema, PDF en base64 y respaldo del servidor", async () => {
    const { provider, calls, keys } = fakeClient(() => message(VALID));
    const outcome = await provider.rank("sk-ant-usuario", REQUEST, new AbortController().signal);
    assert.equal(provider.id, "anthropic");
    assert.deepEqual(keys, ["sk-ant-usuario"], "usa la llave del usuario");
    assert.equal(outcome.ok, true);
    assert.deepEqual(outcome.ok ? outcome.rankings.map((r) => r.score) : [], [80]);

    const params = calls[0]?.params ?? {};
    assert.equal(params.model, "claude-opus-5-5");
    assert.deepEqual(params.output_config, {
      effort: "medium",
      format: { type: "json_schema", schema: RANKING_SCHEMA },
    });
    assert.equal(params.fallbacks, "default");
    assert.deepEqual(params.betas, ["server-side-fallback-2026-07-01"]);
    const [content] = params.messages as { content: Record<string, unknown>[] }[];
    const doc = content?.content[0];
    assert.equal(doc?.type, "document");
    assert.deepEqual(doc?.source, {
      type: "base64",
      media_type: "application/pdf",
      data: Buffer.from("%PDF-1.7 cv").toString("base64"),
    });
    assert.deepEqual(content?.content[1], { type: "text", text: "Criterios y vacantes" });
  });

  it("stop_reason 'refusal' es 'refused' y una salida inválida es 'invalid_output'", async () => {
    const refused = fakeClient(() => ({ stop_reason: "refusal", content: [] }) as unknown as Message);
    assert.deepEqual(await refused.provider.rank("k", REQUEST, new AbortController().signal), {
      ok: false,
      error: "refused",
    });
    const cut = fakeClient(() => message('{"rankings": [', "max_tokens"));
    assert.deepEqual(await cut.provider.rank("k", REQUEST, new AbortController().signal), {
      ok: false,
      error: "invalid_output",
    });
    const wrong = fakeClient(() => message(JSON.stringify({ rankings: [] })));
    assert.deepEqual(await wrong.provider.rank("k", REQUEST, new AbortController().signal), {
      ok: false,
      error: "invalid_output",
    });
  });

  it("mapea los errores del SDK: 401/403 llave inválida, 402 sin saldo, 429/5xx/red no disponible", async () => {
    const cases: [() => Error, string][] = [
      [() => new Anthropic.AuthenticationError(401, {}, "bad key", headers()), "invalid_key"],
      [() => new Anthropic.PermissionDeniedError(403, {}, "forbidden", headers()), "invalid_key"],
      [() => new Anthropic.APIError(402, {}, "billing", headers(), "billing_error"), "no_credit"],
      [() => new Anthropic.RateLimitError(429, {}, "slow", headers()), "unavailable"],
      [() => new Anthropic.InternalServerError(529, {}, "overloaded", headers()), "unavailable"],
      [() => new Anthropic.APIConnectionError({ message: "offline" }), "unavailable"],
    ];
    for (const [error, expected] of cases) {
      const { provider } = fakeClient(() => {
        throw error();
      });
      const outcome = await provider.rank("k", REQUEST, new AbortController().signal);
      assert.deepEqual(outcome, { ok: false, error: expected }, expected);
    }
  });

  it("valida la llave listando modelos; una llave rechazada devuelve false", async () => {
    const good = fakeClient(() => message(VALID));
    assert.equal(await good.provider.validateKey("k"), true);
    const bad = createClaudeProvider(() => ({
      beta: { messages: { create: async () => message(VALID) } },
      models: {
        list: async () => {
          throw new Anthropic.AuthenticationError(401, {}, "bad", headers());
        },
      },
    }));
    assert.equal(await bad.validateKey("k"), false);
  });
});

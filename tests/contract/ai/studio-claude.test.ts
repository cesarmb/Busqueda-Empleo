// 002, contracts/studio-writer.md: Claude escribe borradores del estudio con salida JSON validada.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { type ClaudeClient, createClaudeProvider } from "../../../src/adapters/ai/claude.js";
import { INTERVIEW_SCHEMA, POST_DRAFT_SCHEMA } from "../../../src/domain/studio/writer-port.js";
import { DRAFT_REQUEST, IDEA, INTERVIEW_REQUEST, VALID_DRAFT, VALID_QUESTION } from "./studio-fixtures.js";

type Message = Awaited<ReturnType<ClaudeClient["beta"]["messages"]["create"]>>;

function provider(reply: () => Message) {
  const calls: Record<string, unknown>[] = [];
  const p = createClaudeProvider(() => ({
    beta: {
      messages: {
        async create(params) {
          calls.push(params as unknown as Record<string, unknown>);
          return reply();
        },
      },
    },
    models: { list: async () => ({}) },
  }));
  return { p, calls };
}

const message = (text: string, stop = "end_turn") =>
  ({ stop_reason: stop, content: [{ type: "text", text }] }) as unknown as Message;

describe("Claude en el estudio", () => {
  it("manda solo texto, pide el esquema del borrador y devuelve ganchos y cuerpo", async () => {
    const { p, calls } = provider(() => message(VALID_DRAFT));
    const outcome = await p.draftPost("sk-ant-usuario", DRAFT_REQUEST, new AbortController().signal);
    assert.equal(outcome.ok, true);
    const params = calls[0] ?? {};
    assert.deepEqual(params.output_config, {
      effort: "medium",
      format: { type: "json_schema", schema: POST_DRAFT_SCHEMA },
    });
    const [msg] = params.messages as { content: { type: string; text?: string }[] }[];
    assert.deepEqual(
      msg?.content.map((c) => c.type),
      ["text"],
      "no manda el CV",
    );
    assert.ok(String(msg?.content[0]?.text).includes(IDEA));
  });

  it("corte, salida inválida y errores del SDK se mapean como en el ranking", async () => {
    const cut = provider(() => message('{"hooks": [', "max_tokens"));
    assert.deepEqual(await cut.p.draftPost("k", DRAFT_REQUEST, new AbortController().signal), {
      ok: false,
      error: "invalid_output",
    });
    const failing = provider(() => {
      throw new Anthropic.AuthenticationError(401, {}, "bad key", new Headers());
    });
    assert.deepEqual(await failing.p.draftPost("k", DRAFT_REQUEST, new AbortController().signal), {
      ok: false,
      error: "invalid_key",
    });
  });

  it("la siguiente pregunta pide su esquema y devuelve tema y pregunta", async () => {
    const { p, calls } = provider(() => message(VALID_QUESTION));
    const outcome = await p.nextQuestion("sk-ant-usuario", INTERVIEW_REQUEST, new AbortController().signal);
    assert.equal(outcome.ok ? outcome.value.topic : "", "turning_point");
    assert.deepEqual((calls[0]?.output_config as { format: unknown } | undefined)?.format, {
      type: "json_schema",
      schema: INTERVIEW_SCHEMA,
    });
  });
});

// 002, contracts/studio-writer.md: Claude escribe borradores del estudio con salida JSON validada.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { type ClaudeClient, createClaudeProvider } from "../../../src/adapters/ai/claude.js";
import {
  CLASSIFY_SCHEMA,
  COMMENTS_SCHEMA,
  INTERVIEW_SCHEMA,
  POST_DRAFT_SCHEMA,
  REPLY_SCHEMA,
} from "../../../src/domain/studio/writer-port.js";
import {
  CLASSIFY_REQUEST,
  COMMENTS_REQUEST,
  DRAFT_REQUEST,
  IDEA,
  INTERVIEW_REQUEST,
  REPLY_REQUEST,
  VALID_CLASSIFY,
  VALID_COMMENTS,
  VALID_DRAFT,
  VALID_QUESTION,
  VALID_REPLY,
} from "./studio-fixtures.js";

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
    const outcome = await p.draftPost(
      { apiKey: "sk-ant-usuario" },
      DRAFT_REQUEST,
      new AbortController().signal,
    );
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
    assert.deepEqual(await cut.p.draftPost({ apiKey: "k" }, DRAFT_REQUEST, new AbortController().signal), {
      ok: false,
      error: "invalid_output",
    });
    const failing = provider(() => {
      throw new Anthropic.AuthenticationError(401, {}, "bad key", new Headers());
    });
    assert.deepEqual(
      await failing.p.draftPost({ apiKey: "k" }, DRAFT_REQUEST, new AbortController().signal),
      {
        ok: false,
        error: "invalid_key",
      },
    );
  });

  it("la siguiente pregunta pide su esquema y devuelve tema y pregunta", async () => {
    const { p, calls } = provider(() => message(VALID_QUESTION));
    const outcome = await p.nextQuestion(
      { apiKey: "sk-ant-usuario" },
      INTERVIEW_REQUEST,
      new AbortController().signal,
    );
    assert.equal(outcome.ok ? outcome.value.topic : "", "turning_point");
    assert.deepEqual((calls[0]?.output_config as { format: unknown } | undefined)?.format, {
      type: "json_schema",
      schema: INTERVIEW_SCHEMA,
    });
  });

  it("comentarios y respuesta piden sus esquemas y mandan solo texto", async () => {
    let next = VALID_COMMENTS;
    const { p, calls } = provider(() => message(next));
    assert.equal(
      (await p.draftComments({ apiKey: "sk-ant-usuario" }, COMMENTS_REQUEST, new AbortController().signal))
        .ok,
      true,
    );
    next = VALID_REPLY;
    assert.equal(
      (await p.draftReply({ apiKey: "sk-ant-usuario" }, REPLY_REQUEST, new AbortController().signal)).ok,
      true,
    );
    const formats = calls.map((c) => (c.output_config as { format: unknown } | undefined)?.format);
    assert.deepEqual(formats, [
      { type: "json_schema", schema: COMMENTS_SCHEMA },
      { type: "json_schema", schema: REPLY_SCHEMA },
    ]);
  });

  it("clasificar personas pide su esquema", async () => {
    const { p, calls } = provider(() => message(VALID_CLASSIFY));
    const out = await p.classifyPeople(
      { apiKey: "sk-ant-usuario" },
      CLASSIFY_REQUEST,
      new AbortController().signal,
    );
    assert.equal(out.ok ? out.value.people.length : 0, 2);
    assert.deepEqual((calls[0]?.output_config as { format: unknown } | undefined)?.format, {
      type: "json_schema",
      schema: CLASSIFY_SCHEMA,
    });
  });
});

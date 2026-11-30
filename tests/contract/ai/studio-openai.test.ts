// 002, contracts/studio-writer.md: ChatGPT escribe borradores del estudio con salida JSON validada.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createOpenAiProvider } from "../../../src/adapters/ai/openai.js";
import {
  CLASSIFY_SCHEMA,
  COMMENTS_SCHEMA,
  INTERVIEW_SCHEMA,
  POST_DRAFT_SCHEMA,
  REPLY_SCHEMA,
} from "../../../src/domain/studio/writer-port.js";
import { FakeHttpClient, response } from "../../helpers/fakes.js";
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

const URL_RESPONSES = "https://api.openai.com/v1/responses";
const reply = (text: string) =>
  JSON.stringify({
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text }] }],
  });

function draft(http: FakeHttpClient) {
  return createOpenAiProvider({ http, model: "modelo-config" }).draftPost(
    { apiKey: "sk-usuario" },
    DRAFT_REQUEST,
    new AbortController().signal,
  );
}

describe("ChatGPT en el estudio", () => {
  it("manda las instrucciones, pide el esquema estricto del borrador y no guarda la respuesta", async () => {
    const http = new FakeHttpClient().on(URL_RESPONSES, response(200, reply(VALID_DRAFT)));
    const outcome = await draft(http);
    assert.equal(outcome.ok, true);
    const body = JSON.parse(http.requests[0]?.body ?? "{}");
    assert.equal(body.store, false);
    assert.equal(body.model, "modelo-config");
    const content = body.input[0].content;
    assert.equal(content.length, 1, "no manda el CV");
    assert.ok(String(content[0].text).includes(IDEA));
    assert.deepEqual(body.text.format, {
      type: "json_schema",
      name: "post_draft",
      schema: POST_DRAFT_SCHEMA,
      strict: true,
    });
  });

  it("una salida inválida es invalid_output y los errores se mapean como en el ranking", async () => {
    const bad = new FakeHttpClient().on(URL_RESPONSES, response(200, reply("no es json")));
    assert.deepEqual(await draft(bad), { ok: false, error: "invalid_output" });
    const cases: [number, string, string][] = [
      [401, '{"error":{"type":"invalid_request_error"}}', "invalid_key"],
      [429, '{"error":{"code":"insufficient_quota"}}', "no_credit"],
      [500, '{"error":{"type":"server_error"}}', "unavailable"],
    ];
    for (const [status, body, error] of cases) {
      const http = new FakeHttpClient().on(URL_RESPONSES, response(status, body));
      assert.deepEqual(await draft(http), { ok: false, error }, `${status}`);
    }
  });

  it("la siguiente pregunta pide el esquema estricto interview_question", async () => {
    const http = new FakeHttpClient().on(URL_RESPONSES, response(200, reply(VALID_QUESTION)));
    const outcome = await createOpenAiProvider({ http, model: "m" }).nextQuestion(
      { apiKey: "sk-usuario" },
      INTERVIEW_REQUEST,
      new AbortController().signal,
    );
    assert.equal(outcome.ok ? outcome.value.topic : "", "turning_point");
    const body = JSON.parse(http.requests[0]?.body ?? "{}");
    assert.deepEqual(body.text.format, {
      type: "json_schema",
      name: "interview_question",
      schema: INTERVIEW_SCHEMA,
      strict: true,
    });
  });

  it("comentarios y respuesta piden sus esquemas estrictos", async () => {
    const http = new FakeHttpClient().on(
      URL_RESPONSES,
      response(200, reply(VALID_COMMENTS)),
      response(200, reply(VALID_REPLY)),
    );
    const p = createOpenAiProvider({ http, model: "m" });
    assert.equal(
      (await p.draftComments({ apiKey: "sk-usuario" }, COMMENTS_REQUEST, new AbortController().signal)).ok,
      true,
    );
    assert.equal(
      (await p.draftReply({ apiKey: "sk-usuario" }, REPLY_REQUEST, new AbortController().signal)).ok,
      true,
    );
    const [comments, replyBody] = http.requests.map((r) => JSON.parse(r.body ?? "{}"));
    assert.deepEqual(comments.text.format, {
      type: "json_schema",
      name: "post_comments",
      schema: COMMENTS_SCHEMA,
      strict: true,
    });
    assert.deepEqual(replyBody.text.format, {
      type: "json_schema",
      name: "comment_reply",
      schema: REPLY_SCHEMA,
      strict: true,
    });
    assert.equal(comments.store, false);
  });

  it("clasificar personas pide su esquema estricto", async () => {
    const http = new FakeHttpClient().on(URL_RESPONSES, response(200, reply(VALID_CLASSIFY)));
    const out = await createOpenAiProvider({ http, model: "m" }).classifyPeople(
      { apiKey: "sk-usuario" },
      CLASSIFY_REQUEST,
      new AbortController().signal,
    );
    assert.equal(out.ok ? out.value.people.length : 0, 2);
    const body = JSON.parse(http.requests[0]?.body ?? "{}");
    assert.deepEqual(body.text.format, {
      type: "json_schema",
      name: "people_classes",
      schema: CLASSIFY_SCHEMA,
      strict: true,
    });
  });
});

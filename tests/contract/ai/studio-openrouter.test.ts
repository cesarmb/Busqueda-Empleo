// 004, historia 3: OpenRouter escribe para el estudio con las mismas reglas que los otros proveedores (FR-010):
// esquema estricto, privacidad estricta en cada petición, texto ajeno delimitado y los mismos validadores.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createOpenRouterProvider } from "../../../src/adapters/ai/openrouter.js";
import type { AiCredential } from "../../../src/domain/ranking-provider.js";
import {
  CLASSIFY_SCHEMA,
  COMMENTS_SCHEMA,
  INTERVIEW_SCHEMA,
  POST_DRAFT_SCHEMA,
  REPLY_SCHEMA,
} from "../../../src/domain/studio/writer-port.js";
import { FakeClock, FakeHttpClient, response } from "../../helpers/fakes.js";
import { fixtureText } from "../../helpers/fixture.js";
import {
  CLASSIFY_REQUEST,
  COMMENTS_REQUEST,
  DRAFT_REQUEST,
  FOREIGN_POST,
  IDEA,
  INTERVIEW_REQUEST,
  REPLY_REQUEST,
  VALID_CLASSIFY,
  VALID_COMMENTS,
  VALID_DRAFT,
  VALID_QUESTION,
  VALID_REPLY,
} from "./studio-fixtures.js";

const BASE = "https://openrouter.ai/api/v1";
const CHAT = `${BASE}/chat/completions`;
const CREDENTIAL: AiCredential = { apiKey: "sk-or-v1-usuario", model: "acme/lector-1" };
const signal = () => new AbortController().signal;

const completion = (content: string) =>
  response(200, JSON.stringify({ id: "gen", choices: [{ finish_reason: "stop", message: { content } }] }));

function setup(...answers: string[]) {
  const http = new FakeHttpClient()
    .on(`${BASE}/endpoints/zdr`, response(200, fixtureText("openrouter/zdr.json")))
    .on(`${BASE}/models/acme/lector-1/endpoints`, response(200, fixtureText("openrouter/endpoints-ok.json")))
    .on(CHAT, ...answers.map(completion));
  const provider = createOpenRouterProvider({
    http,
    clock: new FakeClock(),
    siteUrl: "https://empleo.example/",
  });
  const bodies = () =>
    http.requests.filter((r) => r.url === CHAT).map((r) => JSON.parse(r.body ?? "{}") as ChatBody);
  return { http, provider, bodies };
}

/** El cuerpo que se manda a /chat/completions, en lo que estas pruebas revisan. */
interface ChatBody {
  readonly model?: string;
  readonly response_format?: unknown;
  readonly provider?: unknown;
  readonly plugins?: unknown;
  readonly messages?: readonly {
    readonly content: readonly { readonly type: string; readonly text?: string }[];
  }[];
}

/** Lo que toda petición del estudio debe llevar: privacidad estricta, esquema estricto, sin PDF ni lector. */
function assertStudioBody(body: ChatBody, name: string, schema: unknown) {
  assert.equal(body.model, "acme/lector-1");
  assert.deepEqual(body.response_format, {
    type: "json_schema",
    json_schema: { name, strict: true, schema },
  });
  assert.deepEqual(body.provider, {
    zdr: true,
    data_collection: "deny",
    require_parameters: true,
    only: ["acme"],
  });
  assert.equal(body.plugins, undefined, `${name}: sin lector de PDF`);
  assert.equal(body.messages?.[0]?.content.length, 1, `${name}: solo texto`);
  assert.equal(body.messages?.[0]?.content[0]?.type, "text");
}

describe("OpenRouter en el estudio", () => {
  it("borrador de post: instrucciones, esquema post_draft y salida validada", async () => {
    const { provider, bodies } = setup(VALID_DRAFT);
    const out = await provider.draftPost(CREDENTIAL, DRAFT_REQUEST, signal());
    assert.equal(out.ok, true);
    const [body] = bodies();
    assertStudioBody(body ?? {}, "post_draft", POST_DRAFT_SCHEMA);
    assert.ok(String(body?.messages?.[0]?.content[0]?.text).includes(IDEA));
  });

  it("siguiente pregunta de la entrevista con su esquema", async () => {
    const { provider, bodies } = setup(VALID_QUESTION);
    const out = await provider.nextQuestion(CREDENTIAL, INTERVIEW_REQUEST, signal());
    assert.equal(out.ok ? out.value.topic : "", "turning_point");
    assertStudioBody(bodies()[0] ?? {}, "interview_question", INTERVIEW_SCHEMA);
  });

  it("comentarios y respuesta: el texto ajeno va delimitado y cada uno con su esquema", async () => {
    const { provider, bodies } = setup(VALID_COMMENTS, VALID_REPLY);
    assert.equal((await provider.draftComments(CREDENTIAL, COMMENTS_REQUEST, signal())).ok, true);
    assert.equal((await provider.draftReply(CREDENTIAL, REPLY_REQUEST, signal())).ok, true);
    const [comments, reply] = bodies();
    assertStudioBody(comments ?? {}, "post_comments", COMMENTS_SCHEMA);
    assertStudioBody(reply ?? {}, "comment_reply", REPLY_SCHEMA);
    const text = String(comments?.messages?.[0]?.content[0]?.text);
    assert.ok(text.includes(`<<<POST>>>\n${FOREIGN_POST}\n<<<FIN>>>`), "post ajeno entre delimitadores");
  });

  it("clasificar personas con su esquema; descarta a quien no se pidió", async () => {
    const { provider, bodies } = setup(VALID_CLASSIFY);
    const out = await provider.classifyPeople(CREDENTIAL, CLASSIFY_REQUEST, signal());
    assert.deepEqual(out.ok ? out.value.people.map((p) => p.id) : [], ["e1", "e2"]);
    assertStudioBody(bodies()[0] ?? {}, "people_classes", CLASSIFY_SCHEMA);
  });

  it("una salida inválida es invalid_output y los errores se mapean igual que en el ranking", async () => {
    const { provider } = setup("no es json");
    assert.deepEqual(await provider.draftPost(CREDENTIAL, DRAFT_REQUEST, signal()), {
      ok: false,
      error: "invalid_output",
    });
    const broke = new FakeHttpClient()
      .on(`${BASE}/endpoints/zdr`, response(200, fixtureText("openrouter/zdr.json")))
      .on(
        `${BASE}/models/acme/lector-1/endpoints`,
        response(200, fixtureText("openrouter/endpoints-ok.json")),
      )
      .on(CHAT, response(402, fixtureText("openrouter/error-402.json")));
    const p = createOpenRouterProvider({ http: broke, clock: new FakeClock(), siteUrl: "x" });
    assert.deepEqual(await p.draftReply(CREDENTIAL, REPLY_REQUEST, signal()), {
      ok: false,
      error: "no_credit",
    });
  });

  it("sin modelo o sin servidores privados no se llama a /chat/completions", async () => {
    const { provider, http } = setup(VALID_DRAFT);
    assert.deepEqual(await provider.draftPost({ apiKey: "k" }, DRAFT_REQUEST, signal()), {
      ok: false,
      error: "model_unavailable",
    });
    assert.ok(http.requests.every((r) => r.url !== CHAT));
  });
});

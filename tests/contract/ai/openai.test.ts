import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createOpenAiProvider } from "../../../src/adapters/ai/openai.js";
import type { ProviderErrorDetail, RankingRequest } from "../../../src/domain/ranking-provider.js";
import { FakeHttpClient, fixture, response } from "../../helpers/fakes.js";

const URL_RESPONSES = "https://api.openai.com/v1/responses";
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

function rank(http: FakeHttpClient) {
  return createOpenAiProvider({ http, model: "modelo-config" }).rank(
    { apiKey: "sk-usuario" },
    REQUEST,
    new AbortController().signal,
  );
}

describe("proveedor ChatGPT (OpenAI)", () => {
  it("manda el PDF en línea, pide esquema JSON estricto, desactiva el guardado y usa el modelo configurado", async () => {
    const http = new FakeHttpClient().on(URL_RESPONSES, response(200, fixture("ai/openai/response-ok.json")));
    const outcome = await rank(http);
    assert.equal(outcome.ok, true);
    assert.deepEqual(outcome.ok ? outcome.rankings.map((r) => [r.vacancyId, r.score]) : [], [["v1", 82]]);

    const req = http.requests[0];
    assert.equal(req?.method, "POST");
    assert.equal(req?.headers?.authorization, "Bearer sk-usuario");
    const body = JSON.parse(req?.body ?? "{}");
    assert.equal(body.model, "modelo-config");
    assert.equal(body.store, false);
    const [file, text] = body.input[0].content;
    assert.deepEqual(file, {
      type: "input_file",
      filename: "cv.pdf",
      file_data: `data:application/pdf;base64,${Buffer.from("%PDF-1.7 cv").toString("base64")}`,
    });
    assert.deepEqual(text, { type: "input_text", text: "Criterios y vacantes" });
    assert.equal(body.text.format.type, "json_schema");
    assert.equal(body.text.format.strict, true);
    assert.equal(body.text.format.schema.additionalProperties, false);
  });

  it("rechazo del modelo es 'refused' y respuesta incompleta es 'invalid_output'", async () => {
    const refused = new FakeHttpClient().on(
      URL_RESPONSES,
      response(200, fixture("ai/openai/response-refusal.json")),
    );
    assert.deepEqual(await rank(refused), { ok: false, error: "refused" });
    const cut = new FakeHttpClient().on(
      URL_RESPONSES,
      response(200, fixture("ai/openai/response-incomplete.json")),
    );
    assert.deepEqual(await rank(cut), { ok: false, error: "invalid_output" });
  });

  it("una respuesta incompleta o un ranking inválido dejan el motivo en el registro, sin el CV ni las vacantes", async () => {
    const run = async (body: string) => {
      const reports: ProviderErrorDetail[] = [];
      const http = new FakeHttpClient().on(URL_RESPONSES, response(200, body));
      const outcome = await createOpenAiProvider({ http, model: "m", report: (d) => reports.push(d) }).rank(
        { apiKey: "sk-secreta-123" },
        REQUEST,
        new AbortController().signal,
      );
      return { outcome, reports };
    };
    const cut = await run(fixture("ai/openai/response-incomplete.json"));
    assert.deepEqual(cut.outcome, { ok: false, error: "invalid_output" });
    assert.deepEqual(cut.reports, [
      { provider: "openai", message: "respuesta incompleta: max_output_tokens" },
    ]);

    const message = (text: string) =>
      JSON.stringify({
        status: "completed",
        output: [{ type: "message", content: [{ type: "output_text", text }] }],
      });
    const empty = await run(message(JSON.stringify({ rankings: [] })));
    assert.deepEqual(empty.reports, [
      { provider: "openai", message: "ranking inválido: Faltan vacantes en el ranking (1 de 1)" },
    ]);
    const notJson = await run(message("Spring Boot y Java"));
    assert.deepEqual(notJson.reports, [
      { provider: "openai", message: "ranking inválido: La respuesta no es JSON" },
    ]);
    for (const secret of ["sk-secreta-123", "Spring Boot y Java", "Criterios y vacantes"])
      assert.ok(!JSON.stringify([cut.reports, empty.reports, notJson.reports]).includes(secret), secret);
  });

  it("mapea errores: 401 llave inválida, 429 sin cuota, 429 de velocidad y 5xx no disponible", async () => {
    const cases: [number, string, string][] = [
      [401, fixture("ai/openai/error-invalid-key.json"), "invalid_key"],
      [429, fixture("ai/openai/error-insufficient-quota.json"), "no_credit"],
      [429, '{"error":{"code":"rate_limit_exceeded","type":"requests"}}', "unavailable"],
      [500, '{"error":{"code":"server_error"}}', "unavailable"],
      [404, '{"error":{"code":"model_not_found","type":"invalid_request_error"}}', "model_unavailable"],
    ];
    for (const [status, body, expected] of cases) {
      const http = new FakeHttpClient().on(URL_RESPONSES, response(status, body));
      assert.deepEqual(await rank(http), { ok: false, error: expected }, `${status} ${expected}`);
    }
    const offline = new FakeHttpClient().on(URL_RESPONSES, () => {
      throw new Error("sin red");
    });
    assert.deepEqual(await rank(offline), { ok: false, error: "unavailable" });
  });

  it("deja en el registro el detalle técnico de un error, sin la llave", async () => {
    const reports: Record<string, unknown>[] = [];
    const http = new FakeHttpClient().onPrefix(
      "https://api.openai.com/",
      response(400, JSON.stringify({ error: { type: "invalid_request_error", message: "Invalid schema" } })),
    );
    const provider = createOpenAiProvider({
      http,
      model: "modelo-config",
      report: (d) => reports.push({ ...d }),
    });
    await provider.rank({ apiKey: "sk-secreta-123" }, REQUEST, new AbortController().signal);
    assert.deepEqual(reports, [
      { provider: "openai", status: 400, type: "invalid_request_error", message: "Invalid schema" },
    ]);
  });

  it("valida la llave con GET /v1/models", async () => {
    const ok = new FakeHttpClient().on("https://api.openai.com/v1/models", response(200, '{"data":[]}'));
    assert.equal(await createOpenAiProvider({ http: ok, model: "m" }).validateKey("sk"), true);
    assert.equal(ok.requests[0]?.headers?.authorization, "Bearer sk");
    const bad = new FakeHttpClient().on("https://api.openai.com/v1/models", response(401, "{}"));
    assert.equal(await createOpenAiProvider({ http: bad, model: "m" }).validateKey("sk"), false);
  });
});

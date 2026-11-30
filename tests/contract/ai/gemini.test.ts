import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createGeminiProvider } from "../../../src/adapters/ai/gemini.js";
import type { RankingRequest } from "../../../src/domain/ranking-provider.js";
import { FakeHttpClient, fixture, response } from "../../helpers/fakes.js";

const URL_GENERATE = "https://generativelanguage.googleapis.com/v1beta/models/modelo-config:generateContent";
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
  return createGeminiProvider({ http, model: "modelo-config" }).rank(
    { apiKey: "AIza-usuario" },
    REQUEST,
    new AbortController().signal,
  );
}

describe("proveedor Gemini (Google)", () => {
  it("manda el PDF como dato en línea, pide JSON con esquema y usa el modelo configurado", async () => {
    const http = new FakeHttpClient().on(URL_GENERATE, response(200, fixture("ai/gemini/response-ok.json")));
    const outcome = await rank(http);
    assert.equal(outcome.ok, true);
    assert.deepEqual(outcome.ok ? outcome.rankings.map((r) => [r.vacancyId, r.score]) : [], [["v1", 82]]);

    const req = http.requests[0];
    assert.equal(req?.method, "POST");
    assert.equal(req?.headers?.["x-goog-api-key"], "AIza-usuario");
    assert.ok(!req?.url.includes("key="), "la llave no va en la URL");
    const body = JSON.parse(req?.body ?? "{}");
    const [pdf, text] = body.contents[0].parts;
    assert.deepEqual(pdf, {
      inlineData: { mimeType: "application/pdf", data: Buffer.from("%PDF-1.7 cv").toString("base64") },
    });
    assert.deepEqual(text, { text: "Criterios y vacantes" });
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    assert.equal(body.generationConfig.responseJsonSchema.type, "object");
  });

  it("bloqueos de seguridad son 'refused'", async () => {
    for (const name of ["response-blocked", "response-safety"]) {
      const http = new FakeHttpClient().on(URL_GENERATE, response(200, fixture(`ai/gemini/${name}.json`)));
      assert.deepEqual(await rank(http), { ok: false, error: "refused" }, name);
    }
  });

  it("mapea errores: llave inválida, cuota agotada y 5xx", async () => {
    const cases: [number, string, string][] = [
      [400, fixture("ai/gemini/error-invalid-key.json"), "invalid_key"],
      [403, '{"error":{"code":403,"status":"PERMISSION_DENIED"}}', "invalid_key"],
      [429, fixture("ai/gemini/error-quota.json"), "no_credit"],
      [503, '{"error":{"code":503,"status":"UNAVAILABLE"}}', "unavailable"],
      [400, '{"error":{"code":400,"status":"INVALID_ARGUMENT","message":"otra cosa"}}', "unavailable"],
      // Visto en uso real: Google retiró el modelo configurado (gemini-2.5-pro) para cuentas nuevas.
      [
        404,
        '{"error":{"code":404,"status":"NOT_FOUND","message":"This model is no longer available"}}',
        "model_unavailable",
      ],
    ];
    for (const [status, body, expected] of cases) {
      const http = new FakeHttpClient().on(URL_GENERATE, response(status, body));
      assert.deepEqual(await rank(http), { ok: false, error: expected }, `${status} ${expected}`);
    }
  });

  it("una salida que no cumple el esquema es 'invalid_output'", async () => {
    const body = JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"rankings":[]}' }] }, finishReason: "STOP" }],
    });
    const http = new FakeHttpClient().on(URL_GENERATE, response(200, body));
    assert.deepEqual(await rank(http), { ok: false, error: "invalid_output" });
  });

  it("deja en el registro el detalle técnico de un error (estado, tipo y mensaje), sin la llave", async () => {
    const reports: Record<string, unknown>[] = [];
    const http = new FakeHttpClient().onPrefix(
      "https://generativelanguage.googleapis.com/",
      response(
        404,
        JSON.stringify({
          error: { code: 404, message: "models/modelo-config is not found", status: "NOT_FOUND" },
        }),
      ),
    );
    const provider = createGeminiProvider({
      http,
      model: "modelo-config",
      report: (d) => reports.push({ ...d }),
    });
    const outcome = await provider.rank({ apiKey: "AIzaSecreta123" }, REQUEST, new AbortController().signal);
    assert.deepEqual(outcome, { ok: false, error: "model_unavailable" });
    assert.deepEqual(reports, [
      { provider: "gemini", status: 404, type: "NOT_FOUND", message: "models/modelo-config is not found" },
    ]);
    const offline = new FakeHttpClient().onPrefix("https://generativelanguage.googleapis.com/", () => {
      throw new Error("tiempo agotado");
    });
    const offlineReports: Record<string, unknown>[] = [];
    await createGeminiProvider({
      http: offline,
      model: "m",
      report: (d) => offlineReports.push({ ...d }),
    }).rank({ apiKey: "AIzaSecreta123" }, REQUEST, new AbortController().signal);
    assert.match(String(offlineReports[0]?.message), /tiempo agotado/);
    assert.doesNotMatch(JSON.stringify([...reports, ...offlineReports]), /AIzaSecreta123/);
  });

  it("valida la llave listando modelos", async () => {
    const url = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1";
    const ok = new FakeHttpClient().on(url, response(200, '{"models":[]}'));
    assert.equal(await createGeminiProvider({ http: ok, model: "m" }).validateKey("AIza"), true);
    assert.equal(ok.requests[0]?.headers?.["x-goog-api-key"], "AIza");
    const bad = new FakeHttpClient().on(url, response(400, fixture("ai/gemini/error-invalid-key.json")));
    assert.equal(await createGeminiProvider({ http: bad, model: "m" }).validateKey("AIza"), false);
  });
});

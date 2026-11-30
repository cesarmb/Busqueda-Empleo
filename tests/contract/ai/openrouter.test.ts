// 004, contracts/openrouter-adapter.md: el ranking con OpenRouter. Cada petición exige servidores que no guardan ni
// entrenan (con la lista exacta en `provider.only`), salida JSON estricta y que el propio modelo lea el PDF.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createOpenRouterProvider } from "../../../src/adapters/ai/openrouter.js";
import type { HttpResponse } from "../../../src/domain/ports.js";
import type {
  AiCredential,
  ProviderErrorDetail,
  RankingRequest,
} from "../../../src/domain/ranking-provider.js";
import { FakeClock, FakeHttpClient, response } from "../../helpers/fakes.js";
import { fixtureText } from "../../helpers/fixture.js";

const BASE = "https://openrouter.ai/api/v1";
const CHAT = `${BASE}/chat/completions`;
const ZDR = `${BASE}/endpoints/zdr`;
const CREDENTIAL: AiCredential = { apiKey: "sk-or-v1-usuario", model: "acme/lector-1" };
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

const fx = (name: string, status = 200) => response(status, fixtureText(`openrouter/${name}.json`));

function setup(chat: HttpResponse | (() => HttpResponse), zdr: HttpResponse = fx("zdr")) {
  const http = new FakeHttpClient()
    .on(ZDR, zdr)
    .on(`${BASE}/models/acme/lector-1/endpoints`, fx("endpoints-ok"))
    .onPrefix(`${BASE}/models/`, fx("error-404", 404))
    .on(CHAT, typeof chat === "function" ? chat : () => chat);
  const reports: ProviderErrorDetail[] = [];
  const provider = createOpenRouterProvider({
    http,
    clock: new FakeClock(),
    siteUrl: "https://empleo.example/",
    report: (d) => reports.push(d),
  });
  const rank = (credential: AiCredential = CREDENTIAL) =>
    provider.rank(credential, REQUEST, new AbortController().signal);
  return { http, rank, reports };
}

describe("OpenRouter: ranking contra el CV", () => {
  it("el cuerpo exige privacidad estricta, salida estricta y lectura propia del PDF", async () => {
    const { http, rank } = setup(fx("completion-rankings"));
    const outcome = await rank();
    assert.equal(outcome.ok, true);
    assert.deepEqual(outcome.ok ? outcome.rankings.map((r) => [r.vacancyId, r.score]) : [], [["v1", 82]]);

    const req = http.requests.find((r) => r.url === CHAT);
    assert.equal(req?.method, "POST");
    assert.equal(req?.headers?.authorization, "Bearer sk-or-v1-usuario");
    assert.equal(req?.headers?.["content-type"], "application/json");
    assert.equal(req?.headers?.["http-referer"], "https://empleo.example/");
    assert.equal(req?.headers?.["x-openrouter-title"], "Búsqueda de empleo");
    const body = JSON.parse(req?.body ?? "{}");
    assert.equal(body.model, "acme/lector-1");
    assert.deepEqual(body.messages, [
      {
        role: "user",
        content: [
          {
            type: "file",
            file: {
              filename: "cv.pdf",
              file_data: `data:application/pdf;base64,${Buffer.from("%PDF-1.7 cv").toString("base64")}`,
            },
          },
          { type: "text", text: "Criterios y vacantes" },
        ],
      },
    ]);
    assert.equal(body.response_format.type, "json_schema");
    assert.equal(body.response_format.json_schema.name, "rankings");
    assert.equal(body.response_format.json_schema.strict, true);
    assert.equal(body.response_format.json_schema.schema.additionalProperties, false);
    // Solo el servidor de la lista ZDR sin retención de seguridad (Acme), no el que guarda para revisar abusos (Nube).
    assert.deepEqual(body.provider, {
      zdr: true,
      data_collection: "deny",
      require_parameters: true,
      only: ["acme"],
    });
    assert.deepEqual(body.plugins, [{ id: "file-parser", pdf: { engine: "native" } }]);
    assert.equal(body.stream, undefined);
    assert.ok(!JSON.stringify(body).includes("response-healing"));
  });

  it("la variante del modelo no cambia los servidores permitidos", async () => {
    const { http, rank } = setup(fx("completion-rankings"));
    await rank({ apiKey: "k", model: "acme/lector-1:nitro" });
    const body = JSON.parse(http.requests.find((r) => r.url === CHAT)?.body ?? "{}");
    assert.equal(body.model, "acme/lector-1:nitro");
    assert.deepEqual(body.provider.only, ["acme"]);
  });

  it("sin modelo, sin servidores privados o sin poder leer la lista, no se llama a /chat/completions", async () => {
    const cases: [AiCredential, HttpResponse, string][] = [
      [{ apiKey: "k" }, fx("zdr"), "model_unavailable"],
      [CREDENTIAL, fx("zdr-only-safety"), "model_unavailable"],
      [{ apiKey: "k", model: "otro/sin-lista" }, fx("zdr"), "model_unavailable"],
      [CREDENTIAL, fx("error-403-management", 403), "model_unavailable"],
      [CREDENTIAL, fx("error-401", 401), "model_unavailable"],
      [CREDENTIAL, response(503, ""), "unavailable"],
    ];
    for (const [credential, zdr, error] of cases) {
      const { http, rank } = setup(fx("completion-rankings"), zdr);
      assert.deepEqual(await rank(credential), { ok: false, error }, JSON.stringify(credential));
      assert.ok(
        http.requests.every((r) => r.url !== CHAT),
        `${JSON.stringify(credential)}: no debe llamar`,
      );
    }
  });

  it("cada error de OpenRouter da su error del portal (research R7)", async () => {
    const cases: [HttpResponse | (() => HttpResponse), string][] = [
      [fx("error-401", 401), "invalid_key"],
      [fx("error-402", 402), "no_credit"],
      [fx("error-403-budget", 403), "no_credit"],
      [fx("error-403-moderation", 403), "refused"],
      [fx("error-404", 404), "model_unavailable"],
      [fx("error-400", 400), "model_unavailable"],
      [fx("error-503", 503), "model_unavailable"],
      [fx("error-408", 408), "unavailable"],
      [fx("error-429", 429), "unavailable"],
      [fx("error-502", 502), "unavailable"],
      [response(500, "falla"), "unavailable"],
      [
        () => {
          throw new Error("sin red");
        },
        "unavailable",
      ],
    ];
    for (const [chat, error] of cases) {
      const { rank } = setup(chat);
      assert.deepEqual(await rank(), { ok: false, error }, error);
    }
  });

  it("errores dentro de un 200, negativas y respuestas cortadas no pasan por buenas", async () => {
    const cases: [HttpResponse, string][] = [
      [fx("completion-error-top"), "unavailable"],
      [fx("completion-error-choice"), "unavailable"],
      [fx("completion-refusal"), "refused"],
      [fx("completion-length"), "invalid_output"],
      [response(200, '{"id": "gen-x", "choices": []}'), "invalid_output"],
      [response(200, "no es json"), "invalid_output"],
      [response(200, '{"error": {"code": 402, "message": "Sin saldo"}}'), "no_credit"],
    ];
    for (const [chat, error] of cases) {
      const { rank } = setup(chat);
      assert.deepEqual(await rank(), { ok: false, error }, `${chat.body.slice(0, 60)} → ${error}`);
    }
  });

  it("el registro guarda estado y tipo del error, sin el mensaje de OpenRouter, la llave ni el CV (FR-019)", async () => {
    const { rank, reports } = setup(fx("error-402", 402));
    await rank();
    assert.deepEqual(reports, [
      {
        provider: "openrouter",
        status: 402,
        type: "payment_required",
        message: "OpenRouter respondió con error 402",
      },
    ]);
    const all = JSON.stringify(reports);
    assert.ok(!all.includes("sk-or-v1-usuario"));
    assert.ok(!all.includes(Buffer.from("%PDF-1.7 cv").toString("base64")));
  });
});

// 004, contracts/openrouter-adapter.md (`checkModel`) y research R5: validar la llave y el modelo de OpenRouter solo
// con lecturas sin costo. Nunca se llama a /chat/completions al conectar.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createOpenRouterProvider, ZDR_CACHE_MS } from "../../../src/adapters/ai/openrouter.js";
import { FakeClock, FakeHttpClient, response } from "../../helpers/fakes.js";
import { fixtureText } from "../../helpers/fixture.js";

const BASE = "https://openrouter.ai/api/v1";
const KEY_URL = `${BASE}/key`;
const MODEL_URL = `${BASE}/models/acme/lector-1/endpoints`;
const ZDR_URL = `${BASE}/endpoints/zdr`;

function make(http: FakeHttpClient, clock = new FakeClock()) {
  return createOpenRouterProvider({ http, clock, siteUrl: "https://empleo.example" });
}

const ok = (name: string) => response(200, fixtureText(`openrouter/${name}.json`));
const err = (status: number, name: string) => response(status, fixtureText(`openrouter/${name}.json`));

function catalogHttp(model = ok("endpoints-ok"), zdr = ok("zdr")) {
  return new FakeHttpClient().on(MODEL_URL, model).on(ZDR_URL, zdr);
}

describe("OpenRouter: validar la llave", () => {
  it("usa GET /key con la llave como Bearer y solo acepta 200", async () => {
    const http = new FakeHttpClient().on(KEY_URL, ok("key"));
    assert.equal(await make(http).validateKey("sk-or-v1-buena"), true);
    assert.equal(http.requests[0]?.headers?.authorization, "Bearer sk-or-v1-buena");
    assert.equal(http.requests[0]?.method ?? "GET", "GET");

    assert.equal(await make(new FakeHttpClient().on(KEY_URL, err(401, "error-401"))).validateKey("x"), false);
    const down = new FakeHttpClient().on(KEY_URL, () => {
      throw new Error("sin red");
    });
    assert.equal(await make(down).validateKey("x"), false);
  });
});

describe("OpenRouter: revisar el modelo (checkModel)", () => {
  it("ok: lee PDF y tiene un servidor con salida estricta que no guarda nada", async () => {
    const http = catalogHttp();
    assert.equal(await make(http).checkModel("sk-or-v1-buena", "acme/lector-1"), "ok");
    assert.deepEqual(
      http.requests.map((r) => r.url),
      [MODEL_URL, ZDR_URL],
    );
    for (const r of http.requests) assert.equal(r.headers?.authorization, "Bearer sk-or-v1-buena");
  });

  it("el sufijo de variante no va en la ruta; mayúsculas y espacios se limpian", async () => {
    const http = catalogHttp();
    assert.equal(await make(http).checkModel("k", "  Acme/Lector-1:nitro "), "ok");
    assert.equal(http.requests[0]?.url, MODEL_URL);
  });

  it("un modelo gratuito se rechaza sin llamar a nada", async () => {
    const http = catalogHttp();
    assert.equal(await make(http).checkModel("k", "acme/lector-1:free"), "free");
    assert.equal(http.requests.length, 0);
  });

  it("not_found si OpenRouter no conoce el modelo", async () => {
    const http = catalogHttp(err(404, "error-404"));
    assert.equal(await make(http).checkModel("k", "acme/lector-1"), "not_found");
  });

  it("no_file_input si el modelo no lee archivos por sí mismo", async () => {
    assert.equal(
      await make(catalogHttp(ok("endpoints-no-file"))).checkModel("k", "acme/lector-1"),
      "no_file_input",
    );
  });

  it("no_private_endpoint si ningún servidor tiene salida estricta", async () => {
    const http = catalogHttp(ok("endpoints-no-structured"));
    assert.equal(await make(http).checkModel("k", "acme/lector-1"), "no_private_endpoint");
  });

  it("no_private_endpoint si los únicos que cumplen guardan datos para revisar abusos", async () => {
    const http = catalogHttp(ok("endpoints-ok"), ok("zdr-only-safety"));
    assert.equal(await make(http).checkModel("k", "acme/lector-1"), "no_private_endpoint");
  });

  it("privacy_unverifiable si la lista de servidores privados no se puede leer con esa llave (nunca ok)", async () => {
    for (const status of [401, 403]) {
      const http = catalogHttp(ok("endpoints-ok"), err(status, "error-403-management"));
      assert.equal(await make(http).checkModel("k", "acme/lector-1"), "privacy_unverifiable", String(status));
    }
  });

  it("unavailable si OpenRouter no responde o falla con 5xx en cualquier paso", async () => {
    const boom = () => {
      throw new Error("sin red");
    };
    assert.equal(await make(catalogHttp(response(502, ""))).checkModel("k", "acme/lector-1"), "unavailable");
    assert.equal(
      await make(new FakeHttpClient().on(MODEL_URL, boom)).checkModel("k", "acme/lector-1"),
      "unavailable",
    );
    assert.equal(
      await make(catalogHttp(ok("endpoints-ok"), response(503, ""))).checkModel("k", "acme/lector-1"),
      "unavailable",
    );
  });

  it("una respuesta con forma inesperada no se toma por buena", async () => {
    assert.equal(
      await make(catalogHttp(response(200, "no es json"))).checkModel("k", "acme/lector-1"),
      "unavailable",
    );
    assert.equal(
      await make(catalogHttp(ok("endpoints-ok"), response(200, '{"data": "x"}'))).checkModel(
        "k",
        "acme/lector-1",
      ),
      "unavailable",
    );
  });

  it("la lista de servidores privados se guarda una hora en memoria", async () => {
    const clock = new FakeClock();
    const http = catalogHttp();
    const provider = make(http, clock);
    await provider.checkModel("k", "acme/lector-1");
    await provider.checkModel("k", "acme/lector-1");
    assert.equal(http.requests.filter((r) => r.url === ZDR_URL).length, 1);
    clock.advance(ZDR_CACHE_MS + 1);
    await provider.checkModel("k", "acme/lector-1");
    assert.equal(http.requests.filter((r) => r.url === ZDR_URL).length, 2);
  });

  it("al revisar el modelo nunca se llama a /chat/completions", async () => {
    const http = catalogHttp();
    await make(http).checkModel("k", "acme/lector-1");
    assert.ok(http.requests.every((r) => !r.url.includes("/chat/completions")));
  });
});

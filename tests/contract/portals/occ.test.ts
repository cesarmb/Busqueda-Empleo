import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { occAdapter } from "../../../src/adapters/portals/occ.js";
import { FakeHttpClient, fixture, response } from "../../helpers/fakes.js";
import { JAVA_CDMX, portalContext } from "../../helpers/portal.js";

const BASE = "https://www.occ.com.mx/empleos/de-java";
const EMPTY = "<html><head><title>Bolsa de trabajo para cobol | OCC</title></head><body></body></html>";

describe("adaptador de OCC", () => {
  it("lee las tarjetas sin navegador y asigna la modalidad según la URL", async () => {
    const http = new FakeHttpClient()
      .on(
        `${BASE}/en-ciudad-de-mexico/tipo-en-oficina/?tm=30&page=1`,
        response(200, fixture("occ/listing-java-cdmx.html")),
      )
      .onPrefix("https://www.occ.com.mx/", response(200, EMPTY));
    const outcome = await occAdapter.search(JAVA_CDMX, portalContext(http));
    assert.equal(outcome.ok, true);
    const list = outcome.ok ? outcome.vacancies : [];
    assert.ok(list.length >= 20, `pocas: ${list.length}`);
    const first = list[0];
    assert.equal(first?.title, "Desarrollador Java Cobranza");
    assert.equal(first?.company, "Grupo Salinas");
    assert.equal(first?.link, "https://www.occ.com.mx/empleo/oferta/21383923/");
    assert.equal(first?.modality, "Presencial");
    assert.equal(first?.location, "Coyoacán, Ciudad de México");
    assert.equal(first?.salary, "$ 32,000 - $ 37,000 Mensual");
    assert.deepEqual([first?.publishedOn, first?.publishedApprox], ["Hace ~1 mes", true]);
    assert.equal(first?.description, null, "OCC solo da la tarjeta");
  });

  it("consulta híbrido y remoto con sus URLs", async () => {
    const http = new FakeHttpClient().onPrefix("https://www.occ.com.mx/", response(200, EMPTY));
    await occAdapter.search(JAVA_CDMX, portalContext(http));
    const urls = http.requests.map((r) => r.url);
    assert.ok(urls.includes(`${BASE}/en-ciudad-de-mexico/tipo-home-office-mixto/?tm=30&page=1`));
    assert.ok(urls.includes(`${BASE}/tipo-home-office-remoto/?tm=30&page=1`));
  });

  it("el sueldo oculto queda como null", async () => {
    const http = new FakeHttpClient()
      .on(
        `${BASE}/en-ciudad-de-mexico/tipo-en-oficina/?tm=30&page=1`,
        response(200, fixture("occ/listing-java-cdmx.html")),
      )
      .onPrefix("https://www.occ.com.mx/", response(200, EMPTY));
    const outcome = await occAdapter.search(JAVA_CDMX, portalContext(http));
    const hidden = outcome.ok
      ? outcome.vacancies.find((v) => v.title === "Backend Java Microservicios")
      : undefined;
    assert.equal(hidden?.salary, null);
  });

  it("sin resultados devuelve ok vacío", async () => {
    const http = new FakeHttpClient().onPrefix("https://www.occ.com.mx/", response(200, EMPTY));
    assert.deepEqual(await occAdapter.search({ ...JAVA_CDMX, topic: "cobol" }, portalContext(http)), {
      ok: true,
      vacancies: [],
    });
  });

  it("la verificación de Cloudflare es 'blocked' y no se reintenta", async () => {
    const http = new FakeHttpClient().onPrefix(
      "https://www.occ.com.mx/",
      response(403, fixture("occ/cloudflare-challenge.html")),
    );
    const outcome = await occAdapter.search(JAVA_CDMX, portalContext(http));
    assert.equal(outcome.ok ? "" : outcome.error.kind, "blocked");
    assert.equal(http.requests.length, 1);
  });

  it("estructura distinta es 'changed'", async () => {
    const http = new FakeHttpClient().onPrefix(
      "https://www.occ.com.mx/",
      response(200, "<html><body>x</body></html>"),
    );
    const outcome = await occAdapter.search(JAVA_CDMX, portalContext(http));
    assert.equal(outcome.ok ? "" : outcome.error.kind, "changed");
  });
});

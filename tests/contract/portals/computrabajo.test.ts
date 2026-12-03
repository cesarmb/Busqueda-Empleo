import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computrabajoAdapter } from "../../../src/adapters/portals/computrabajo.js";
import { FakeHttpClient, fixture, response } from "../../helpers/fakes.js";
import { JAVA_CDMX, portalContext } from "../../helpers/portal.js";

const BASE = "https://mx.computrabajo.com";
const EMPTY = "<html><body><h1>0 Ofertas de trabajo de cobol</h1></body></html>";

function http() {
  return new FakeHttpClient()
    .on(
      `${BASE}/trabajo-de-java-en-ciudad-de-mexico?pubdate=30&p=1`,
      response(200, fixture("computrabajo/java-cdmx.html")),
    )
    .on(`${BASE}/trabajo-de-java-en-ciudad-de-mexico?pubdate=30&p=2`, response(200, EMPTY))
    .on(`${BASE}/trabajo-de-java-en-remoto?pubdate=30&p=1`, response(200, EMPTY))
    .onPrefix(`${BASE}/ofertas-de-trabajo/`, response(200, fixture("computrabajo/detail.html")));
}

describe("adaptador de Computrabajo", () => {
  it("lee tarjetas de CDMX con empresa, ubicación, sueldo, fecha y modalidad", async () => {
    const ctx = portalContext(http());
    const outcome = await computrabajoAdapter.search(JAVA_CDMX, ctx);
    assert.equal(outcome.ok, true);
    const list = outcome.ok ? outcome.vacancies : [];
    assert.ok(list.length >= 10, `pocas vacantes: ${list.length}`);
    const first = list[0];
    assert.match(first?.link ?? "", /^https:\/\/mx\.computrabajo\.com\/ofertas-de-trabajo\/[^#]+$/);
    assert.match(first?.location ?? "", /Ciudad de México/);
    assert.ok(["Presencial", "Híbrido", "Remoto"].includes(first?.modality ?? ""));
    assert.match(first?.publishedOn ?? "", /^\d{4}-\d{2}-\d{2}$|^Hace ~/);
    assert.ok(
      list.some((v) => (v.salary ?? "").includes("$")),
      "algunas traen sueldo",
    );
    assert.ok(
      list.every((v) => v.company.trim() !== ""),
      "todas traen empresa",
    );
    assert.ok(ctx.progress.length > 0, "informa avance");
  });

  it("completa la descripción con el JSON-LD del detalle", async () => {
    const outcome = await computrabajoAdapter.search(JAVA_CDMX, portalContext(http()));
    const first = outcome.ok ? outcome.vacancies[0] : undefined;
    assert.ok((first?.description ?? "").length > 50);
  });

  it("solo remoto consulta la URL de remoto", async () => {
    const fake = http();
    await computrabajoAdapter.search({ ...JAVA_CDMX, modalities: ["remote"] }, portalContext(fake));
    assert.ok(fake.requests.every((r) => !r.url.includes("en-ciudad-de-mexico")));
    assert.ok(fake.requests.some((r) => r.url.includes("en-remoto")));
  });

  it("una búsqueda sin resultados devuelve ok vacío", async () => {
    const empty = new FakeHttpClient().onPrefix(BASE, response(200, EMPTY));
    assert.deepEqual(
      await computrabajoAdapter.search({ ...JAVA_CDMX, topic: "cobol" }, portalContext(empty)),
      {
        ok: true,
        vacancies: [],
      },
    );
  });

  it("la página de 'no hay ofertas' (sin título de resultados) es una búsqueda vacía, no un cambio del portal", async () => {
    // Forma de la página que Computrabajo mostró el 2026-12-03 para "invoice specialist": sin <h1> de resultados.
    const noOffers = `<html><head><title>Trabajo de invoice specialist en Ciudad de México DF | Bolsa de trabajo México</title></head>
      <body><div class="box_border"><p class="fs24">¡Ups! Parece que no hay ofertas para el empleo que buscas.</p>
      <p>¿Probamos de nuevo?</p></div></body></html>`;
    const fake = new FakeHttpClient().onPrefix(BASE, response(200, noOffers));
    assert.deepEqual(
      await computrabajoAdapter.search({ ...JAVA_CDMX, topic: "invoice specialist" }, portalContext(fake)),
      { ok: true, vacancies: [] },
    );
  });

  it("estructura distinta es 'changed' y 403 es 'blocked'", async () => {
    const odd = new FakeHttpClient().onPrefix(BASE, response(200, "<html><body>nada</body></html>"));
    const r1 = await computrabajoAdapter.search(JAVA_CDMX, portalContext(odd));
    assert.equal(r1.ok ? "" : r1.error.kind, "changed");
    const blocked = new FakeHttpClient().onPrefix(BASE, response(403));
    const r2 = await computrabajoAdapter.search(JAVA_CDMX, portalContext(blocked));
    assert.equal(r2.ok ? "" : r2.error.kind, "blocked");
  });
});

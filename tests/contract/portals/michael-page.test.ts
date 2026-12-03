import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { michaelPageAdapter } from "../../../src/adapters/portals/michael-page.js";
import { FakeHttpClient, fixture, response } from "../../helpers/fakes.js";
import { JAVA_CDMX, portalContext } from "../../helpers/portal.js";

const BASE = "https://www.michaelpage.com.mx";
const LIST = `${BASE}/jobs/tecnolog%C3%ADas-de-la-informaci%C3%B3n?sort_by=most_recent&page=`;
const EMPTY =
  "<html><body><h1>Tecnologías De La Información</h1><p>Lo sentimos, no tenemos ninguna oferta activa para tu búsqueda.</p></body></html>";

function http() {
  return new FakeHttpClient()
    .on(`${LIST}0`, response(200, fixture("michael-page/it-page0.html")))
    .on(`${LIST}1`, response(200, EMPTY))
    .on(`${BASE}/jobs/ia`, response(200, EMPTY))
    .onPrefix(`${BASE}/job-detail/`, response(200, fixture("michael-page/detail.html")));
}

describe("adaptador de Michael Page", () => {
  it("lee el listado, filtra por tema y completa con el JSON-LD del detalle", async () => {
    const outcome = await michaelPageAdapter.search({ ...JAVA_CDMX, topic: "python" }, portalContext(http()));
    assert.equal(outcome.ok, true);
    const vacancies = outcome.ok ? outcome.vacancies : [];
    const python = vacancies.find((v) => v.title.includes("Python"));
    assert.ok(python, "encuentra la vacante de Python del listado");
    assert.match(python?.link ?? "", /^https:\/\/www\.michaelpage\.com\.mx\/job-detail\//);
    assert.equal(python?.modality, "Remoto");
    assert.match(python?.salary ?? "", /MXN/);
    assert.match(python?.company ?? "", /^Michael Page \(cliente: /);
    assert.match(python?.publishedOn ?? "", /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(python?.publishedApprox, false);
    assert.ok((python?.description ?? "").length > 50, "trae la descripción del detalle");
    assert.equal(python?.applicants, null);
  });

  it("un tema sin coincidencias devuelve ok con lista vacía", async () => {
    const outcome = await michaelPageAdapter.search({ ...JAVA_CDMX, topic: "cobol" }, portalContext(http()));
    assert.deepEqual(outcome, { ok: true, vacancies: [] });
  });

  it("un listado vacío con su estructura normal devuelve ok sin vacantes", async () => {
    const empty = new FakeHttpClient().onPrefix(BASE, response(200, EMPTY));
    assert.deepEqual(await michaelPageAdapter.search(JAVA_CDMX, portalContext(empty)), {
      ok: true,
      vacancies: [],
    });
  });

  it("una página con estructura distinta es 'changed'", async () => {
    const odd = new FakeHttpClient().onPrefix(BASE, response(200, "<html><body>otra cosa</body></html>"));
    const outcome = await michaelPageAdapter.search(JAVA_CDMX, portalContext(odd));
    assert.equal(outcome.ok ? "" : outcome.error.kind, "changed");
  });

  it("429 persistente es rate_limited y 403 es blocked", async () => {
    const limited = new FakeHttpClient().onPrefix(BASE, response(429));
    const r1 = await michaelPageAdapter.search(JAVA_CDMX, portalContext(limited));
    assert.equal(r1.ok ? "" : r1.error.kind, "rate_limited");
    const blocked = new FakeHttpClient().onPrefix(BASE, response(403));
    const r2 = await michaelPageAdapter.search(JAVA_CDMX, portalContext(blocked));
    assert.equal(r2.ok ? "" : r2.error.kind, "blocked");
    assert.equal(blocked.requests.length, 1, "no reintenta ante bloqueo");
  });

  it("se detiene si la búsqueda se cancela y devuelve lo que tenga", async () => {
    const controller = new AbortController();
    controller.abort();
    const outcome = await michaelPageAdapter.search(
      JAVA_CDMX,
      portalContext(http(), { signal: controller.signal }),
    );
    assert.equal(outcome.ok ? "" : outcome.error.kind, "unknown");
  });

  it("Michael Page es lento: pide hasta 45 s por página y reintenta una vez si se agota el tiempo", async () => {
    const timeout = () => {
      throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    };
    const fake = http().on(`${LIST}0`, timeout, response(200, fixture("michael-page/it-page0.html")));
    const outcome = await michaelPageAdapter.search({ ...JAVA_CDMX, topic: "python" }, portalContext(fake));
    assert.equal(outcome.ok, true, "el reintento salva la búsqueda");
    assert.equal(fake.requests.filter((r) => r.url === `${LIST}0`).length, 2);
    assert.ok(
      fake.requests.every((r) => r.timeoutMs === 45_000),
      "todas sus peticiones piden 45 s",
    );

    const always = http().on(`${LIST}0`, timeout);
    const failed = await michaelPageAdapter.search(JAVA_CDMX, portalContext(always));
    assert.equal(failed.ok ? "" : failed.error.kind, "timeout", "con dos tiempos agotados se rinde");
    assert.equal(always.requests.filter((r) => r.url === `${LIST}0`).length, 2, "solo un reintento");
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hirelineAdapter } from "../../../src/adapters/portals/hireline.js";
import { FakeHttpClient, fixture, response } from "../../helpers/fakes.js";
import { JAVA_CDMX, portalContext } from "../../helpers/portal.js";

const BASE = "https://hireline.io";
const MX = `${BASE}/mx/empleos?jd=1&k=java&page=`;
const REMOTE = `${BASE}/remoto/empleos?l=latam&k=java&page=`;
const EMPTY = "<html><head><title>Empleos de cobol en México - Página 1</title></head><body></body></html>";
const OTHER_DETAIL = `<html><head><script type="application/ld+json">{"@type":"JobPosting","title":"Otro","description":"<p>Pruebas manuales de software</p>","datePosted":"2026-11-20"}</script></head><body><p>Inglés : Nivel Básico</p></body></html>`;

function http() {
  return new FakeHttpClient()
    .on(`${MX}1`, response(200, fixture("hireline/mx-java.html")))
    .on(`${REMOTE}1`, response(200, fixture("hireline/remoto-java.html")))
    .on(`${BASE}/mx/empleos/java-cloud-engineer/115063`, response(200, fixture("hireline/detail.html")))
    .onPrefix(`${BASE}/mx/empleos/`, response(200, OTHER_DETAIL))
    .onPrefix(`${BASE}/remoto/empleos/`, response(200, OTHER_DETAIL))
    .onPrefix(BASE, response(200, EMPTY));
}

describe("adaptador de Hireline", () => {
  it("lee la tarjeta y la completa con el JSON-LD y el nivel de inglés del detalle", async () => {
    const ctx = portalContext(http());
    const outcome = await hirelineAdapter.search(JAVA_CDMX, ctx);
    assert.equal(outcome.ok, true);
    const list = outcome.ok ? outcome.vacancies : [];
    const java = list.find((v) => v.link === `${BASE}/mx/empleos/java-cloud-engineer/115063`);
    assert.ok(java, "encuentra la vacante de Java");
    assert.equal(java?.title, "Java Cloud Engineer");
    assert.equal(java?.company, "Capital Empresarial Horizonte");
    assert.equal(java?.location, "Ciudad de México");
    assert.equal(java?.modality, "Híbrido");
    assert.equal(java?.salary, "$80,000 a 90,000 MXN (Bruto)");
    assert.deepEqual([java?.publishedOn, java?.publishedApprox], ["2026-11-23", false]);
    assert.match(java?.description ?? "", /^Inglés: Nivel Avanzado\. .*Spring Boot/);
    assert.ok(ctx.progress.length > 0, "informa avance");
  });

  it("la palabra clave sola no basta: descarta las que no mencionan el tema", async () => {
    const outcome = await hirelineAdapter.search(JAVA_CDMX, portalContext(http()));
    const titles = outcome.ok ? outcome.vacancies.map((v) => v.title) : [];
    assert.ok(!titles.some((t) => /QA Tester|Salesforce|Growth Marketing/.test(t)), titles.join(", "));
  });

  it("las tarjetas del tablero remoto son remotas y el sueldo oculto es null", async () => {
    const fake = new FakeHttpClient()
      .on(`${REMOTE}1`, response(200, fixture("hireline/remoto-java.html")))
      .onPrefix(
        `${BASE}/remoto/empleos/`,
        response(200, OTHER_DETAIL.replace("Pruebas manuales", "Backend Java")),
      )
      .onPrefix(BASE, response(200, EMPTY));
    const outcome = await hirelineAdapter.search(
      { ...JAVA_CDMX, modalities: ["remote"], windowDays: 15 },
      portalContext(fake),
    );
    const list = outcome.ok ? outcome.vacancies : [];
    assert.ok(list.length > 0);
    assert.ok(list.every((v) => v.modality === "Remoto"));
    assert.ok(list.every((v) => v.salary === null || v.salary.includes("$")));
    assert.ok(
      list.every((v) => v.title !== "Tester funcional"),
      "'Hace más de 30 días' queda fuera de una ventana de 15",
    );
    assert.ok(
      fake.requests.every((r) => !r.url.startsWith(`${BASE}/mx/empleos?`)),
      "solo consulta remoto",
    );
  });

  it("sin resultados devuelve ok vacío", async () => {
    const empty = new FakeHttpClient().onPrefix(BASE, response(200, EMPTY));
    assert.deepEqual(await hirelineAdapter.search({ ...JAVA_CDMX, topic: "cobol" }, portalContext(empty)), {
      ok: true,
      vacancies: [],
    });
  });

  it("estructura distinta es 'changed' y 403 es 'blocked'", async () => {
    const odd = new FakeHttpClient().onPrefix(BASE, response(200, "<html><body>nada</body></html>"));
    const r1 = await hirelineAdapter.search(JAVA_CDMX, portalContext(odd));
    assert.equal(r1.ok ? "" : r1.error.kind, "changed");
    const blocked = new FakeHttpClient().onPrefix(BASE, response(403));
    const r2 = await hirelineAdapter.search(JAVA_CDMX, portalContext(blocked));
    assert.equal(r2.ok ? "" : r2.error.kind, "blocked");
    assert.equal(blocked.requests.length, 1, "no reintenta ante bloqueo");
  });
});

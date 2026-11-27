import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APIFY_ITEMS_PER_RUN } from "../../../src/adapters/portals/apify-common.js";
import { occAdapter } from "../../../src/adapters/portals/occ.js";
import { OCC_ACTOR } from "../../../src/adapters/portals/occ-apify.js";
import { FakeHttpClient, fixture, response } from "../../helpers/fakes.js";
import { JAVA_CDMX, portalContext } from "../../helpers/portal.js";

const API = "https://api.apify.com/v2";
const START = `${API}/acts/corvuslab~occ-mundial-jobs-scraper/runs?waitForFinish=15`;
const ITEMS = `${API}/datasets/DS456/items?clean=true&format=json&offset=0&limit=100`;
const TOKEN = { apifyToken: "apify_api_usuario" };

function http(start = response(201, fixture("apify/run-succeeded.json"))) {
  return new FakeHttpClient().on(START, start).on(ITEMS, response(200, fixture("occ/apify-dataset.json")));
}

describe("adaptador de OCC vía Apify (corvuslab)", () => {
  it("usa el actor elegido en la prueba del 2026-11-27", () => {
    assert.equal(OCC_ACTOR, "corvuslab/occ-mundial-jobs-scraper");
  });

  it("con Apify conectado pide al actor una corrida en la ciudad y otra de home office en todo México", async () => {
    const fake = http();
    await occAdapter.search(JAVA_CDMX, portalContext(fake, { connection: TOKEN }));
    const inputs = fake.requests.filter((r) => r.url === START).map((r) => JSON.parse(r.body ?? "{}"));
    const common = { maxResults: APIFY_ITEMS_PER_RUN, descriptionFormat: "text", compact: false };
    assert.deepEqual(inputs, [
      { ...common, query: "java", location: "Ciudad de México" },
      { ...common, query: "java home office", location: "" },
    ]);
    assert.ok(
      fake.requests.every((r) => r.url.startsWith("https://api.apify.com/")),
      "con Apify no se consulta occ.com.mx directamente",
    );
    assert.equal(fake.requests[0]?.headers?.authorization, "Bearer apify_api_usuario");
  });

  it("solo presencial o híbrido hace una sola corrida; solo remoto, solo la de home office", async () => {
    const onsite = http();
    await occAdapter.search(
      { ...JAVA_CDMX, modalities: ["onsite"] },
      portalContext(onsite, { connection: TOKEN }),
    );
    assert.deepEqual(
      onsite.requests.filter((r) => r.url === START).map((r) => JSON.parse(r.body ?? "{}").query),
      ["java"],
    );
    const remote = http();
    await occAdapter.search(
      { ...JAVA_CDMX, modalities: ["remote"] },
      portalContext(remote, { connection: TOKEN }),
    );
    assert.deepEqual(
      remote.requests.filter((r) => r.url === START).map((r) => JSON.parse(r.body ?? "{}").query),
      ["java home office"],
    );
  });

  it("mapea sueldo, modalidad, fecha, ubicación y descripción; filtra por tema y quita repetidos", async () => {
    const outcome = await occAdapter.search(JAVA_CDMX, portalContext(http(), { connection: TOKEN }));
    assert.equal(outcome.ok, true);
    const list = outcome.ok ? outcome.vacancies : [];
    assert.ok(!list.some((v) => v.title === "Mesero"), "el ruido sin el tema se descarta");
    assert.equal(list.length, 5, "las dos corridas traen las mismas vacantes y se cuentan una vez");

    const cobranza = list.find((v) => v.title === "Desarrollador Java Cobranza");
    assert.equal(cobranza?.link, "https://www.occ.com.mx/empleo/oferta/21383923-desarrollador-java-cobranza");
    assert.equal(cobranza?.company, "Grupo Salinas");
    assert.equal(cobranza?.salary, "$32,000 - $37,000 MXN Mensual");
    assert.equal(cobranza?.modality, "Presencial");
    assert.equal(cobranza?.location, "Coyoacán, Ciudad de México");
    assert.deepEqual([cobranza?.publishedOn, cobranza?.publishedApprox], ["2026-10-28", false]);
    assert.match(cobranza?.description ?? "", /Totalplay/);
    assert.equal(cobranza?.applicants, null);

    assert.equal(list.find((v) => v.title === "Java Developer")?.modality, "Híbrido");
    assert.equal(list.find((v) => v.title === "Java Developer")?.salary, null);
    assert.equal(list.find((v) => v.title === "Desarrollador Java Backend")?.modality, "Remoto");
  });

  it("si el actor cambia su formato y nada se puede leer, lo reporta como cambio del portal", async () => {
    const fake = new FakeHttpClient()
      .on(START, response(201, fixture("apify/run-succeeded.json")))
      .on(ITEMS, response(200, JSON.stringify([{ otro: "formato" }])));
    const outcome = await occAdapter.search(JAVA_CDMX, portalContext(fake, { connection: TOKEN }));
    assert.deepEqual(outcome.ok ? null : outcome.error, { kind: "changed" });
  });

  it("si Apify rechaza el token, la conexión queda caducada", async () => {
    const outcome = await occAdapter.search(
      JAVA_CDMX,
      portalContext(http(response(401, "{}")), { connection: TOKEN }),
    );
    assert.deepEqual(outcome.ok ? null : outcome.error, { kind: "expired" });
  });

  it("sin Apify conectado sigue con la lectura directa de occ.com.mx como respaldo", async () => {
    const fake = new FakeHttpClient().onPrefix(
      "https://www.occ.com.mx/",
      response(200, fixture("occ/listing-java-cdmx.html")),
    );
    const outcome = await occAdapter.search(JAVA_CDMX, portalContext(fake));
    assert.ok(fake.requests.length > 0);
    assert.ok(fake.requests.every((r) => r.url.startsWith("https://www.occ.com.mx/")));
    assert.equal(outcome.ok, true);
  });
});

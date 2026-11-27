import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APIFY_ITEMS_PER_RUN } from "../../../src/adapters/portals/apify-common.js";
import { linkedinAdapter } from "../../../src/adapters/portals/linkedin.js";
import { FakeHttpClient, fixture, response } from "../../helpers/fakes.js";
import { JAVA_CDMX, portalContext } from "../../helpers/portal.js";

const API = "https://api.apify.com/v2";
const START = `${API}/acts/curious_coder~linkedin-jobs-scraper/runs?waitForFinish=15`;
const ITEMS = `${API}/datasets/DS456/items?clean=true&format=json&offset=0&limit=100`;
const TOKEN = { apifyToken: "apify_api_usuario" };

function http(start = response(201, fixture("apify/run-succeeded.json"))) {
  return new FakeHttpClient().on(START, start).on(ITEMS, response(200, fixture("linkedin/dataset.json")));
}

describe("adaptador de LinkedIn (Apify)", () => {
  it("pide al actor por filtros, sin cookies, con la ventana y el límite por corrida", async () => {
    const fake = http();
    await linkedinAdapter.search(JAVA_CDMX, portalContext(fake, { connection: TOKEN }));
    const inputs = fake.requests.filter((r) => r.url === START).map((r) => JSON.parse(r.body ?? "{}"));
    assert.deepEqual(inputs, [
      {
        keywords: "java",
        location: "Mexico City, Mexico",
        datePosted: "pastMonth",
        limitPerSource: APIFY_ITEMS_PER_RUN,
        scrapeCompany: false,
      },
      {
        keywords: "java remote",
        location: "Mexico",
        datePosted: "pastMonth",
        limitPerSource: APIFY_ITEMS_PER_RUN,
        scrapeCompany: false,
      },
    ]);
    assert.ok(
      fake.requests.every((r) => r.url.startsWith("https://api.apify.com/")),
      "nunca habla con LinkedIn directamente ni usa la cuenta del usuario",
    );
    assert.ok(fake.requests.every((r) => r.headers?.cookie === undefined));
    assert.equal(fake.requests[0]?.headers?.authorization, "Bearer apify_api_usuario");
  });

  it("la ventana de 7 días es pastWeek y la de 1 día past24Hours", async () => {
    for (const [windowDays, expected] of [
      [7, "pastWeek"],
      [1, "past24Hours"],
    ] as const) {
      const fake = http();
      await linkedinAdapter.search(
        { ...JAVA_CDMX, windowDays, modalities: ["onsite"] },
        portalContext(fake, { connection: TOKEN }),
      );
      assert.equal(JSON.parse(fake.requests[0]?.body ?? "{}").datePosted, expected);
    }
  });

  it("mapea postedAt, applicantsCount, descriptionText y el link sin parámetros; filtra por tema", async () => {
    const outcome = await linkedinAdapter.search(JAVA_CDMX, portalContext(http(), { connection: TOKEN }));
    assert.equal(outcome.ok, true);
    const list = outcome.ok ? outcome.vacancies : [];
    assert.ok(!list.some((v) => v.title === "Mesero"), "el ruido sin el tema se descarta");
    assert.equal(new Set(list.map((v) => v.link)).size, list.length, "sin repetidos entre corridas");
    const astecI = list.find((v) => v.company === "AsTecI S.A. de C.V.");
    assert.equal(
      astecI?.link,
      "https://mx.linkedin.com/jobs/view/desarrollador-cobol-backend-java-%E2%80%93-microservicios-at-asteci-s-a-de-c-v-4488197657",
    );
    assert.deepEqual([astecI?.publishedOn, astecI?.publishedApprox], ["2026-11-06", false]);
    assert.equal(astecI?.applicants, 25);
    assert.equal(astecI?.salary, null);
    assert.equal(astecI?.modality, "Híbrido");
    assert.equal(astecI?.location, "Miguel Hidalgo, Mexico City, Mexico");
    assert.match(astecI?.description ?? "", /Spring Boot/);
    assert.equal(list.find((v) => v.title.includes("Remote Work"))?.modality, "Remoto");
  });

  it("lanza las dos corridas a la vez para no pasar del límite de 150 s (recorrido de quickstart)", async () => {
    const fake = http();
    await linkedinAdapter.search(JAVA_CDMX, portalContext(fake, { connection: TOKEN }));
    const urls = fake.requests.map((r) => r.url);
    const starts = urls.flatMap((u, i) => (u === START ? [i] : []));
    const firstItems = urls.indexOf(ITEMS);
    assert.equal(starts.length, 2);
    assert.ok(
      starts.every((i) => i < firstItems),
      "la segunda corrida arranca antes de leer los resultados de la primera",
    );
  });

  it("si una corrida falla y la otra no, conserva lo que sí llegó", async () => {
    let starts = 0;
    const fake = new FakeHttpClient()
      .on(START, () => {
        starts += 1;
        return starts === 1
          ? response(201, fixture("apify/run-succeeded.json"))
          : response(500, JSON.stringify({ error: { type: "internal" } }));
      })
      .on(ITEMS, response(200, fixture("linkedin/dataset.json")));
    const outcome = await linkedinAdapter.search(JAVA_CDMX, portalContext(fake, { connection: TOKEN }));
    assert.equal(outcome.ok, false);
    assert.ok(!outcome.ok && outcome.partial.length > 0, "las vacantes de la corrida buena se conservan");
  });

  it("sin token de Apify falla por conexión sin hacer peticiones", async () => {
    const fake = http();
    const outcome = await linkedinAdapter.search(JAVA_CDMX, portalContext(fake));
    assert.deepEqual(outcome, { ok: false, error: { kind: "connection" }, partial: [] });
    assert.equal(fake.requests.length, 0);
  });

  it("un token rechazado por Apify es 'expired'", async () => {
    const outcome = await linkedinAdapter.search(
      JAVA_CDMX,
      portalContext(http(response(401, fixture("apify/error-401.json"))), { connection: TOKEN }),
    );
    assert.equal(outcome.ok ? "" : outcome.error.kind, "expired");
  });
});

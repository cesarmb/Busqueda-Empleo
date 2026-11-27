import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APIFY_ITEMS_PER_RUN } from "../../../src/adapters/portals/apify-common.js";
import { indeedAdapter } from "../../../src/adapters/portals/indeed.js";
import { FakeHttpClient, fixture, response } from "../../helpers/fakes.js";
import { JAVA_CDMX, portalContext } from "../../helpers/portal.js";

const API = "https://api.apify.com/v2";
const START = `${API}/acts/valig~indeed-jobs-scraper/runs?waitForFinish=15`;
const ITEMS = `${API}/datasets/DS456/items?clean=true&format=json&offset=0&limit=100`;
const TOKEN = { apifyToken: "apify_api_usuario" };

function http(
  start = response(201, fixture("apify/run-succeeded.json")),
  items = fixture("indeed/dataset.json"),
) {
  return new FakeHttpClient().on(START, start).on(ITEMS, response(200, items));
}

describe("adaptador de Indeed (Apify, valig/indeed-jobs-scraper)", () => {
  it("pide Indeed México por título, ubicación, ventana y límite", async () => {
    const fake = http();
    await indeedAdapter.search(JAVA_CDMX, portalContext(fake, { connection: TOKEN }));
    const inputs = fake.requests.filter((r) => r.url === START).map((r) => JSON.parse(r.body ?? "{}"));
    assert.deepEqual(inputs, [
      {
        country: "mx",
        title: "java",
        location: "Ciudad de México",
        limit: APIFY_ITEMS_PER_RUN,
        datePosted: "",
      },
      { country: "mx", title: "java", location: "remote", limit: APIFY_ITEMS_PER_RUN, datePosted: "" },
    ]);
  });

  it("ventanas de 1, 7 y 15 días usan los filtros del actor", async () => {
    for (const [windowDays, expected] of [
      [1, "1"],
      [7, "7"],
      [15, "14"],
    ] as const) {
      const fake = http();
      await indeedAdapter.search(
        { ...JAVA_CDMX, windowDays, modalities: ["onsite"] },
        portalContext(fake, { connection: TOKEN }),
      );
      assert.equal(JSON.parse(fake.requests[0]?.body ?? "{}").datePosted, expected);
    }
  });

  it("mapea empresa, ciudad, modalidad, sueldo, fecha y descripción; filtra por tema", async () => {
    const outcome = await indeedAdapter.search(JAVA_CDMX, portalContext(http(), { connection: TOKEN }));
    assert.equal(outcome.ok, true);
    const list = outcome.ok ? outcome.vacancies : [];
    assert.ok(!list.some((v) => v.title === "Cajero"));
    const java = list.find((v) => v.title === "Desarrollador Java Senior");
    assert.equal(java?.company, "Banco Ejemplo");
    assert.equal(java?.link, "https://mx.indeed.com/viewjob?jk=a1b2c3d4e5f60718");
    assert.equal(java?.location, "Ciudad de México");
    assert.equal(java?.modality, "Híbrido");
    assert.equal(java?.salary, "$55,000 - $70,000 MXN mensual");
    assert.deepEqual([java?.publishedOn, java?.publishedApprox], ["2026-11-24", false]);
    assert.match(java?.description ?? "", /Spring Boot/);
    const remote = list.find((v) => v.title.startsWith("Backend Engineer"));
    assert.equal(remote?.modality, "Remoto");
    assert.equal(remote?.salary, null);
    assert.equal(
      list.find((v) => v.title === "Arquitecto de Software")?.salary,
      "$900,000 - $1,200,000 MXN por año",
    );
  });

  it("sin token falla por conexión sin peticiones; 401 es 'expired'; un actor fallido es 'unknown'", async () => {
    const fake = http();
    assert.deepEqual(await indeedAdapter.search(JAVA_CDMX, portalContext(fake)), {
      ok: false,
      error: { kind: "connection" },
      partial: [],
    });
    assert.equal(fake.requests.length, 0);
    const expired = await indeedAdapter.search(
      JAVA_CDMX,
      portalContext(http(response(401, fixture("apify/error-401.json"))), { connection: TOKEN }),
    );
    assert.equal(expired.ok ? "" : expired.error.kind, "expired");
    const failed = await indeedAdapter.search(
      JAVA_CDMX,
      portalContext(http(response(201, fixture("apify/run-failed.json"))), { connection: TOKEN }),
    );
    assert.equal(failed.ok ? "" : failed.error.kind, "unknown");
  });

  it("una respuesta sin la forma esperada es 'changed'", async () => {
    const outcome = await indeedAdapter.search(
      JAVA_CDMX,
      portalContext(http(undefined, JSON.stringify([{ algo: "distinto" }])), { connection: TOKEN }),
    );
    assert.equal(outcome.ok ? "" : outcome.error.kind, "changed");
  });
});

// 005, contracts/google-jobs-adapter.md: Google Empleos con el actor `crw/google-jobs-scraper` de Apify y el token de la
// persona. Trae las vacantes de JobLeads (y de otras bolsas) sin leer jobleads.com ni google.com (FR-003).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APIFY_ITEMS_PER_RUN } from "../../../src/adapters/portals/apify-common.js";
import {
  GOOGLE_JOBS_ACTOR,
  googleJobsAdapter,
  googleSearchLink,
} from "../../../src/adapters/portals/google-jobs.js";
import type { HttpRequest } from "../../../src/domain/ports.js";
import { FakeHttpClient, fixture, response } from "../../helpers/fakes.js";
import { JAVA_CDMX, portalContext } from "../../helpers/portal.js";

const API = "https://api.apify.com/v2";
// 005: cada corrida lleva tope de 60 s (en la prueba real del 2026-12-04 la remota se colgó 2.5 min).
const START = `${API}/acts/crw~google-jobs-scraper/runs?waitForFinish=15&timeout=60`;
const items = (ds: string) => `${API}/datasets/${ds}/items?clean=true&format=json&offset=0&limit=100`;
const TOKEN = { apifyToken: "apify_api_usuario" };

const run = (ds: string) =>
  response(201, JSON.stringify({ data: { id: `RUN-${ds}`, status: "SUCCEEDED", defaultDatasetId: ds } }));

/** La corrida remota (keyword con "remoto") lee su propio dataset. */
function http() {
  return new FakeHttpClient()
    .on(START, (req: HttpRequest) =>
      JSON.parse(req.body ?? "{}").keyword.endsWith(" remoto") ? run("DSR") : run("DSC"),
    )
    .on(items("DSC"), response(200, fixture("google-jobs/dataset-cdmx.json")))
    .on(items("DSR"), response(200, fixture("google-jobs/dataset-remoto.json")));
}

async function search(query = JAVA_CDMX, fake = http()) {
  const outcome = await googleJobsAdapter.search(query, portalContext(fake, { connection: TOKEN }));
  return { outcome, fake, list: outcome.ok ? outcome.vacancies : [] };
}

describe("adaptador de Google Empleos (Apify)", () => {
  it("es el actor elegido en la prueba del 2026-12-03 y el portal google_jobs", () => {
    assert.equal(GOOGLE_JOBS_ACTOR, "crw/google-jobs-scraper");
    assert.equal(googleJobsAdapter.id, "google_jobs");
  });

  it("pide una corrida por plan: la ciudad para presencial/híbrido y 'remoto' en México; siempre en México y en español", async () => {
    const { fake } = await search();
    const inputs = fake.requests.filter((r) => r.url === START).map((r) => JSON.parse(r.body ?? "{}"));
    const base = {
      maxResults: APIFY_ITEMS_PER_RUN,
      gl: "mx",
      hl: "es",
      datePosted: "month",
      fetchJobDetails: false,
    };
    assert.deepEqual(inputs, [
      { keyword: "java", location: "Ciudad de México, México", ...base },
      { keyword: "java remoto", location: "México", ...base },
    ]);
    assert.ok(
      fake.requests.every((r) => r.url.startsWith("https://api.apify.com/")),
      "nunca habla con jobleads.com ni con google.com (FR-003)",
    );
    assert.equal(fake.requests[0]?.headers?.authorization, "Bearer apify_api_usuario");
  });

  it("la ventana de días se pide con el rango más chico que la cubre (research R3)", async () => {
    for (const [windowDays, expected] of [
      [1, "week"],
      [7, "week"],
      [15, "week2"],
      [30, "month"],
    ] as const) {
      const { fake } = await search({ ...JAVA_CDMX, windowDays, modalities: ["onsite"] });
      assert.equal(JSON.parse(fake.requests[0]?.body ?? "{}").datePosted, expected, String(windowDays));
    }
  });

  it("convierte cada campo: bolsa sin 'a través de', fecha, sueldo, descripción y modalidad", async () => {
    const { list } = await search();
    const senior = list.find((v) => v.title === "Desarrollador Java Senior | Híbrido CDMX");
    assert.equal(senior?.company, "Ejemplo Sistemas");
    assert.equal(senior?.via, "JobLeads");
    assert.equal(senior?.location, "Ciudad de México, CDMX");
    assert.equal(senior?.salary, "De $600 k a $900 k por año");
    assert.deepEqual([senior?.publishedOn, senior?.publishedApprox], ["2026-11-24", false]);
    assert.equal(senior?.modality, "Híbrido");
    assert.match(senior?.description ?? "", /Spring Boot/);
    assert.equal(list.find((v) => v.title === "Ingeniero Java")?.via, "LinkedIn");
    assert.equal(list.find((v) => v.company === "Empresa no indicada")?.via, null, "via vacío queda null");
    assert.equal(list.find((v) => v.title.startsWith("Senior Java Engineer"))?.modality, "Remoto");
  });

  it("enlace principal: el de su bolsa, absoluto en google.com, con la búsqueda en Google como respaldo", async () => {
    const { list } = await search();
    const senior = list.find((v) => v.title === "Desarrollador Java Senior | Híbrido CDMX");
    assert.equal(
      senior?.link,
      "https://www.google.com/goto?url=CAES-jobleads-1&gsessionid=ABC",
      "el de JobLeads, no el primero",
    );
    assert.equal(
      senior?.fallbackLink,
      googleSearchLink("Desarrollador Java Senior | Híbrido CDMX", "Ejemplo Sistemas"),
    );
    assert.equal(
      googleSearchLink("Java Dev", "Acme & Co"),
      "https://www.google.com/search?ibp=htl;jobs&q=Java%20Dev%20Acme%20%26%20Co",
    );
  });

  it("sin enlace para postularse: el principal es la búsqueda en Google y no lleva respaldo (clarificación 1)", async () => {
    const { list } = await search();
    const backend = list.find((v) => v.title === "Java Backend Developer");
    assert.equal(backend?.link, googleSearchLink("Java Backend Developer", "Demo Fintech"));
    assert.equal(backend?.fallbackLink, null);
  });

  it("descarta las que no traen título; sin empresa queda 'Empresa no indicada'", async () => {
    const { list } = await search();
    assert.ok(!list.some((v) => v.company === "Sin Título SA"));
    assert.ok(list.some((v) => v.company === "Empresa no indicada"));
  });

  it("sin token falla por conexión sin peticiones; un token rechazado es 'expired'; un actor fallido, 'unknown'", async () => {
    const none = http();
    assert.deepEqual(await googleJobsAdapter.search(JAVA_CDMX, portalContext(none)), {
      ok: false,
      error: { kind: "connection" },
      partial: [],
    });
    assert.equal(none.requests.length, 0);
    const expired = new FakeHttpClient().on(START, response(401, fixture("apify/error-401.json")));
    const e = await googleJobsAdapter.search(JAVA_CDMX, portalContext(expired, { connection: TOKEN }));
    assert.equal(e.ok ? "" : e.error.kind, "expired");
    const broken = new FakeHttpClient().on(START, response(201, fixture("apify/run-failed.json")));
    const b = await googleJobsAdapter.search(JAVA_CDMX, portalContext(broken, { connection: TOKEN }));
    assert.equal(b.ok ? "" : b.error.kind, "unknown");
  });

  it("si la corrida remota se agota sin traer nada, se conservan las vacantes de la ciudad (prueba real del 2026-12-04)", async () => {
    const timedOut = response(
      201,
      JSON.stringify({ data: { id: "RUN-DSR", status: "TIMED-OUT", defaultDatasetId: "DSR" } }),
    );
    const fake = new FakeHttpClient()
      .on(START, (req: HttpRequest) =>
        JSON.parse(req.body ?? "{}").keyword.endsWith(" remoto") ? timedOut : run("DSC"),
      )
      .on(items("DSC"), response(200, fixture("google-jobs/dataset-cdmx.json")))
      .on(items("DSR"), response(200, "[]"));
    const { outcome, list } = await search(JAVA_CDMX, fake);
    assert.equal(outcome.ok, true);
    assert.ok(list.some((v) => v.title === "Desarrollador Java Senior | Híbrido CDMX"));
  });

  it("con la cuenta de Apify sin saldo del mes, el portal falla con 'quota'", async () => {
    const blocked = new FakeHttpClient().on(
      START,
      response(
        403,
        JSON.stringify({ error: { type: "platform-feature-disabled", message: "monthly usage" } }),
      ),
    );
    const out = await googleJobsAdapter.search(JAVA_CDMX, portalContext(blocked, { connection: TOKEN }));
    assert.equal(out.ok ? "" : out.error.kind, "quota");
  });
});

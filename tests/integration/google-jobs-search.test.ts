// 005, historia 2: Google Empleos de punta a punta en una búsqueda, con el adaptador real sobre un Apify falso y un
// LinkedIn falso que trae una vacante repetida. Ventana, piso salarial, remotos, duplicados, bolsa y consola.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { googleJobsAdapter } from "../../src/adapters/portals/google-jobs.js";
import type { PortalAdapter } from "../../src/adapters/portals/types.js";
import type { HttpRequest } from "../../src/domain/ports.js";
import { runSearch } from "../../src/jobs/run-search.js";
import { createHealthRepo } from "../../src/storage/repositories/health.js";
import { createSearchesRepo } from "../../src/storage/repositories/searches.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { createVacanciesRepo } from "../../src/storage/repositories/vacancies.js";
import { freshDb } from "../helpers/db.js";
import { FakeHttpClient, fixture, ManualClock, response, SequentialIdGenerator } from "../helpers/fakes.js";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";

const API = "https://api.apify.com/v2";
const START = `${API}/acts/crw~google-jobs-scraper/runs?waitForFinish=15&timeout=60`;
const items = (ds: string) => `${API}/datasets/${ds}/items?clean=true&format=json&offset=0&limit=100`;
const run = (ds: string) =>
  response(201, JSON.stringify({ data: { id: `RUN-${ds}`, status: "SUCCEEDED", defaultDatasetId: ds } }));

function apify() {
  return new FakeHttpClient()
    .on(START, (req: HttpRequest) =>
      JSON.parse(req.body ?? "{}").keyword.endsWith(" remoto") ? run("DSR") : run("DSC"),
    )
    .on(items("DSC"), response(200, fixture("google-jobs/dataset-cdmx.json")))
    .on(items("DSR"), response(200, fixture("google-jobs/dataset-remoto.json")));
}

/** LinkedIn falso: la misma vacante que Google Empleos trae vía JobLeads ("Java Backend Developer" de Demo Fintech). */
const fakeLinkedIn: PortalAdapter = {
  id: "linkedin",
  search: async () => ({
    ok: true,
    vacancies: [
      {
        title: "Java Backend Developer",
        company: "Demo Fintech",
        link: "https://mx.linkedin.com/jobs/view/1",
        location: "Ciudad de México, CDMX",
        modality: "Presencial",
        salary: null,
        publishedOn: "2026-11-26",
        publishedApprox: false,
        description: "Backend con Java 21 y Kafka, presencial en Polanco. Descripción completa de LinkedIn.",
        applicants: 12,
      },
    ],
  }),
};

describe("Google Empleos en una búsqueda", () => {
  async function searchOnce() {
    const db = freshDb();
    // Reloj manual: con uno que salta las esperas, el límite de 150 s por portal vencería al instante.
    const clock = new ManualClock("2026-11-27T18:00:00.000Z");
    const ids = new SequentialIdGenerator();
    const userId = createUsersRepo(db, clock, ids).create({ email: "a@b.mx", name: "Ana", role: "user" }).id;
    const searches = createSearchesRepo(db, clock, ids);
    const vacancies = createVacanciesRepo(db, ids);
    const http = apify();
    const job = searches.create({
      userId,
      filters: {
        topics: ["java"],
        windowDays: 7,
        modalities: ["onsite", "hybrid", "remote"],
        location: "Ciudad de México",
        salaryFloor: 70_000,
      },
      portals: ["google_jobs", "linkedin"],
      withRanking: false,
      rankingProvider: null,
    });
    await runSearch(
      {
        searches,
        vacancies,
        health: createHealthRepo(db, clock, ids),
        adapters: new Map<string, PortalAdapter>([
          ["google_jobs", googleJobsAdapter],
          ["linkedin", fakeLinkedIn],
        ]) as never,
        isPortalActive: () => true,
        http,
        clock,
        apifyTokenFor: () => "apify_api_usuario",
      },
      job.id,
      new AbortController().signal,
    );
    const all = vacancies.all(job.id);
    return { job: searches.get(job.id), all, byTitle: (t: string) => all.filter((v) => v.title === t) };
  }

  it("la ventana de días deja fuera la vacante de hace 10 días (SC-002)", async () => {
    const { all } = await searchOnce();
    assert.ok(!all.some((v) => v.title === "Desarrollador Java Jr"));
  });

  it("el sueldo anual se compara con el piso mensual: 900 k al año (75,000 al mes) pasa un piso de 70,000", async () => {
    const { byTitle } = await searchOnce();
    assert.equal(byTitle("Desarrollador Java Senior | Híbrido CDMX").length, 1);
  });

  it("una vacante remota con ubicación 'Cualquier lugar' entra en la búsqueda de CDMX con modalidad remota (US2-4)", async () => {
    const { byTitle } = await searchOnce();
    const remote = byTitle("Senior Java Engineer (remoto en México)");
    assert.equal(remote.length, 1);
    assert.equal(remote[0]?.modality, "Remoto");
  });

  it("la vacante repetida entre corridas y con LinkedIn aparece una vez, con ambos portales y su bolsa (SC-003)", async () => {
    const { all } = await searchOnce();
    const backend = all.filter((v) => v.company.toLowerCase() === "demo fintech");
    assert.equal(backend.length, 1);
    assert.deepEqual([...(backend[0]?.portals ?? [])].sort(), ["google_jobs", "linkedin"]);
    assert.equal(backend[0]?.via, "JobLeads");
    assert.match(
      backend[0]?.description ?? "",
      /Descripción completa de LinkedIn/,
      "gana la versión con más datos",
    );
  });

  it("la vacante guardada conserva la bolsa y el enlace de respaldo; la consola muestra Google Empleos", async () => {
    const { byTitle, job } = await searchOnce();
    const senior = byTitle("Desarrollador Java Senior | Híbrido CDMX")[0];
    assert.equal(senior?.via, "JobLeads");
    assert.match(senior?.fallbackLink ?? "", /^https:\/\/www\.google\.com\/search\?ibp=htl;jobs&q=/);
    const portal = job?.progress.find((p) => p.id === "google_jobs");
    assert.equal(portal?.state, "ok");
    assert.ok((portal?.count ?? 0) > 0);
  });
});

describe("Google Empleos no gasta Apify sin lanzar la búsqueda (constitución 1.1.0)", () => {
  it("con Google Empleos elegido, abrir Portales y Buscar no llama a api.apify.com", async () => {
    const http = new FakeHttpClient();
    const w = fullApp({ http });
    const admin = await w.login(ADMIN_EMAIL);
    await admin.post("/portals/selection", { portalIds: "google_jobs" });
    for (const path of ["/portals", "/search", "/connect"])
      assert.equal((await admin.get(path)).status, 200, path);
    assert.ok(
      http.requests.every((r) => !r.url.startsWith("https://api.apify.com/")),
      "ninguna llamada a Apify al solo mirar",
    );
  });
});

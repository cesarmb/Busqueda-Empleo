// SC-002: los primeros resultados llegan antes de 1 min y la búsqueda termina antes de 3 min con los seis
// portales, con 1 búsqueda y con 4 simultáneas de personas distintas. El tiempo es simulado (ManualClock) y
// cada portal falso tarda lo medido. OCC se lee sin navegador (no hizo falta la excepción de FR-024a), así que
// no hay una página de navegador compartida que obligue a turnarse.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PortalAdapter } from "../../src/adapters/portals/types.js";
import type { SearchFilters } from "../../src/domain/filters.js";
import { PORTAL_IDS, type PortalId } from "../../src/domain/vacancy.js";
import { createSearchQueue } from "../../src/jobs/queue.js";
import { PORTAL_TIMEOUT_MS, runSearch } from "../../src/jobs/run-search.js";
import { createHealthRepo } from "../../src/storage/repositories/health.js";
import { createSearchesRepo } from "../../src/storage/repositories/searches.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { createVacanciesRepo } from "../../src/storage/repositories/vacancies.js";
import { freshDb } from "../helpers/db.js";
import { FakeHttpClient, ManualClock, SequentialIdGenerator } from "../helpers/fakes.js";

const SECOND = 1_000;
const FIRST_RESULTS_LIMIT = 60 * SECOND;
const SEARCH_LIMIT = 180 * SECOND;

/**
 * Lo que tarda cada portal por tema. OCC responde rápido aunque sea con el bloqueo; Computrabajo es el más
 * lento porque lee la descripción de cada vacante con pausas de cortesía; LinkedIn e Indeed esperan la corrida
 * del actor de Apify (~25 s).
 */
const LATENCY_MS: Readonly<Record<PortalId, number>> = {
  occ: 3 * SECOND,
  hireline: 8 * SECOND,
  michael_page: 6 * SECOND,
  computrabajo: 45 * SECOND,
  linkedin: 25 * SECOND,
  indeed: 25 * SECOND,
  // 005: la corrida del actor de Google Empleos tardó 10 s en la prueba real.
  google_jobs: 10 * SECOND,
};

const FILTERS: SearchFilters = {
  topics: ["java", "ia"],
  windowDays: 30,
  modalities: ["onsite", "hybrid", "remote"],
  location: "Ciudad de México",
  salaryFloor: null,
};

function slowAdapter(id: PortalId, latencyMs: number | "never"): PortalAdapter {
  return {
    id,
    async search(query, ctx) {
      if (latencyMs === "never") await new Promise<never>(() => {});
      else await ctx.clock.sleep(latencyMs, ctx.signal);
      return {
        ok: true,
        vacancies: [
          {
            title: `${query.topic} en ${id}`,
            company: `Empresa ${id}`,
            link: `https://example.com/${id}/${query.topic}`,
            location: "Ciudad de México",
            modality: "Remoto",
            salary: null,
            publishedOn: "2026-11-25",
            publishedApprox: false,
            description: null,
            applicants: null,
          },
        ],
      };
    },
  };
}

/** Lanza `searchCount` búsquedas de personas distintas y mide, en tiempo simulado, cuándo pasa cada cosa. */
async function measure(
  searchCount: number,
  latency: (id: PortalId) => number | "never" = (id) => LATENCY_MS[id],
) {
  const db = freshDb();
  const clock = new ManualClock();
  const ids = new SequentialIdGenerator();
  const users = createUsersRepo(db, clock, ids);
  const searches = createSearchesRepo(db, clock, ids);
  const vacancies = createVacanciesRepo(db, ids);
  const deps = {
    searches,
    vacancies,
    health: createHealthRepo(db, clock, ids),
    adapters: new Map(PORTAL_IDS.map((id) => [id, slowAdapter(id, latency(id))])),
    isPortalActive: () => true,
    http: new FakeHttpClient(),
    clock,
  };
  const queue = createSearchQueue({ searches, run: (jobId, signal) => runSearch(deps, jobId, signal) });
  const jobs = Array.from({ length: searchCount }, (_, n) => {
    const user = users.create({ email: `u${n}@b.mx`, name: `U${n}`, role: "user" });
    return searches.create({
      userId: user.id,
      filters: FILTERS,
      portals: [...PORTAL_IDS],
      withRanking: false,
    });
  });
  queue.start();

  const firstResultsAt = new Map<string, number>();
  const finishedAt = new Map<string, number>();
  for (
    let elapsed = 0;
    elapsed <= SEARCH_LIMIT + 60 * SECOND && finishedAt.size < jobs.length;
    elapsed += SECOND
  ) {
    for (const job of jobs) {
      if (!firstResultsAt.has(job.id) && vacancies.count(job.id) > 0) firstResultsAt.set(job.id, elapsed);
      const status = searches.get(job.id)?.status;
      if (!finishedAt.has(job.id) && status !== "queued" && status !== "running")
        finishedAt.set(job.id, elapsed);
    }
    await clock.advance(SECOND);
  }
  return { jobs, firstResultsAt, finishedAt, searches };
}

describe("tiempos de búsqueda (SC-002)", () => {
  for (const count of [1, 4]) {
    it(`con ${count} búsqueda(s) de 6 portales: primeros resultados < 1 min y fin < 3 min`, async () => {
      const { jobs, firstResultsAt, finishedAt, searches } = await measure(count);
      for (const job of jobs) {
        const first = firstResultsAt.get(job.id);
        const done = finishedAt.get(job.id);
        assert.ok(
          first !== undefined && first < FIRST_RESULTS_LIMIT,
          `primeros resultados a los ${first} ms`,
        );
        assert.ok(done !== undefined && done < SEARCH_LIMIT, `terminó a los ${done} ms`);
        assert.equal(searches.get(job.id)?.status, "done");
      }
    });
  }

  it("un portal que nunca responde se corta a los 150 s y la búsqueda termina antes de 3 min", async () => {
    assert.equal(PORTAL_TIMEOUT_MS, 150 * SECOND);
    const { jobs, finishedAt, firstResultsAt, searches } = await measure(4, (id) =>
      id === "computrabajo" ? "never" : LATENCY_MS[id],
    );
    for (const job of jobs) {
      const done = finishedAt.get(job.id) ?? Number.POSITIVE_INFINITY;
      assert.ok(done <= PORTAL_TIMEOUT_MS + SECOND && done < SEARCH_LIMIT, `terminó a los ${done} ms`);
      assert.ok((firstResultsAt.get(job.id) ?? Number.POSITIVE_INFINITY) < FIRST_RESULTS_LIMIT);
      const job2 = searches.get(job.id);
      assert.equal(job2?.status, "done_with_failures");
      assert.match(job2?.progress.find((p) => p.id === "computrabajo")?.error ?? "", /150 s/);
    }
  });
});

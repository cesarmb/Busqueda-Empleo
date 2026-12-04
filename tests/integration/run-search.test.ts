import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { PortalAdapter, PortalOutcome, RawVacancy } from "../../src/adapters/portals/types.js";
import type { SearchFilters } from "../../src/domain/filters.js";
import type { PortalId } from "../../src/domain/vacancy.js";
import { PORTAL_TIMEOUT_MS, runSearch } from "../../src/jobs/run-search.js";
import type { Database } from "../../src/storage/db.js";
import { createHealthRepo } from "../../src/storage/repositories/health.js";
import { createSearchesRepo, type SearchesRepo } from "../../src/storage/repositories/searches.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { createVacanciesRepo, type VacanciesRepo } from "../../src/storage/repositories/vacancies.js";
import { freshDb } from "../helpers/db.js";
import { FakeHttpClient, flush, ManualClock, SequentialIdGenerator } from "../helpers/fakes.js";

const FILTERS: SearchFilters = {
  topics: ["java"],
  windowDays: 30,
  modalities: ["onsite", "hybrid", "remote"],
  location: "Ciudad de México",
  salaryFloor: null,
};

function raw(over: Partial<RawVacancy> = {}): RawVacancy {
  return {
    title: "Desarrollador Java",
    company: "Acme",
    link: "https://example.com/1",
    location: "Ciudad de México",
    modality: "Híbrido",
    salary: null,
    publishedOn: "2026-11-20",
    publishedApprox: false,
    description: null,
    applicants: null,
    ...over,
  };
}

function adapter(
  id: PortalId,
  search: (topic: string, signal: AbortSignal) => Promise<PortalOutcome>,
  calls: string[] = [],
): PortalAdapter {
  return {
    id,
    search(query, ctx) {
      calls.push(`${id}:${query.topic}`);
      return search(query.topic, ctx.signal);
    },
  };
}

const ok = (vacancies: RawVacancy[]): Promise<PortalOutcome> => Promise.resolve({ ok: true, vacancies });

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("orquestador de búsqueda", () => {
  let db: Database;
  let clock: ManualClock;
  let searches: SearchesRepo;
  let vacancies: VacanciesRepo;
  let userId: string;

  beforeEach(() => {
    db = freshDb();
    clock = new ManualClock();
    const ids = new SequentialIdGenerator();
    userId = createUsersRepo(db, clock, ids).create({ email: "a@b.mx", name: "Ana", role: "user" }).id;
    searches = createSearchesRepo(db, clock, ids);
    vacancies = createVacanciesRepo(db, ids);
  });

  function deps(adapters: PortalAdapter[]) {
    return {
      searches,
      vacancies,
      health: createHealthRepo(db, clock, new SequentialIdGenerator("h")),
      adapters: new Map(adapters.map((a) => [a.id, a])),
      isPortalActive: (id: PortalId) =>
        Number(db.prepare("SELECT active FROM portals WHERE id = ?").get(id)?.active) === 1,
      http: new FakeHttpClient(),
      clock,
    };
  }

  function healthRows() {
    return db
      .prepare("SELECT portal_id, ok, error_message FROM portal_health_events ORDER BY portal_id")
      .all();
  }

  it("consulta solo los portales seleccionados y activos", async () => {
    db.prepare("UPDATE portals SET active = 0 WHERE id = 'occ'").run();
    const calls: string[] = [];
    const job = searches.create({
      userId,
      filters: FILTERS,
      portals: ["michael_page", "computrabajo", "occ"],
      withRanking: false,
    });
    const status = await runSearch(
      deps([
        adapter("michael_page", () => ok([]), calls),
        adapter("computrabajo", () => ok([]), calls),
        adapter("occ", () => ok([]), calls),
        adapter("hireline", () => ok([]), calls),
      ]),
      job.id,
      new AbortController().signal,
    );
    assert.deepEqual(calls.sort(), ["computrabajo:java", "michael_page:java"]);
    assert.equal(status, "done");
    assert.deepEqual(
      searches.get(job.id)?.progress.map((p) => p.id),
      ["michael_page", "computrabajo"],
    );
  });

  it("un portal que falla no detiene a los demás y queda con su error", async () => {
    const job = searches.create({
      userId,
      filters: FILTERS,
      portals: ["occ", "computrabajo"],
      withRanking: false,
    });
    const status = await runSearch(
      deps([
        adapter("occ", () => Promise.resolve({ ok: false, error: { kind: "blocked" }, partial: [] })),
        adapter("computrabajo", () => ok([raw()])),
      ]),
      job.id,
      new AbortController().signal,
    );
    assert.equal(status, "done_with_failures");
    const saved = searches.get(job.id);
    assert.equal(saved?.status, "done_with_failures");
    assert.ok(saved?.finishedAt);
    const occ = saved?.progress.find((p) => p.id === "occ");
    assert.equal(occ?.state, "failed");
    assert.match(occ?.error ?? "", /bloque/i);
    assert.deepEqual(
      saved?.progress.find((p) => p.id === "computrabajo"),
      {
        id: "computrabajo",
        state: "ok",
        count: 1,
        finishedAt: clock.now().toISOString(),
      },
    );
    assert.equal(occ?.finishedAt, clock.now().toISOString(), "la consola muestra cuándo terminó cada portal");
    assert.equal(vacancies.count(job.id), 1);
    assert.deepEqual(
      healthRows().map((r) => [r.portal_id, r.ok]),
      [
        ["computrabajo", 1],
        ["occ", 0],
      ],
    );
  });

  it("la falta o caducidad de la conexión del usuario no cuenta como falla del portal en su salud", async () => {
    const job = searches.create({
      userId,
      filters: FILTERS,
      portals: ["linkedin", "indeed"],
      withRanking: false,
    });
    await runSearch(
      deps([
        adapter("linkedin", () => Promise.resolve({ ok: false, error: { kind: "connection" }, partial: [] })),
        adapter("indeed", () => Promise.resolve({ ok: false, error: { kind: "expired" }, partial: [] })),
      ]),
      job.id,
      new AbortController().signal,
    );
    const progress = searches.get(job.id)?.progress ?? [];
    assert.ok(
      progress.every((p) => p.state === "failed"),
      "la búsqueda sí muestra la falla al usuario",
    );
    assert.deepEqual(healthRows(), [], "el panel de salud no culpa al portal por la conexión del usuario");
  });

  it("el contador del portal cuenta vacantes únicas, sin duplicados entre temas", async () => {
    const job = searches.create({
      userId,
      filters: { ...FILTERS, topics: ["java", "spring"] },
      portals: ["computrabajo"],
      withRanking: false,
    });
    await runSearch(
      deps([adapter("computrabajo", () => ok([raw(), raw({ title: "Sr Desarrollador Java" })]))]),
      job.id,
      new AbortController().signal,
    );
    assert.equal(vacancies.count(job.id), 1);
    assert.equal(searches.get(job.id)?.progress[0]?.count, 1);
  });

  it("pasa el token de Apify del usuario a los portales y marca la conexión caducada si Apify lo rechaza", async () => {
    const tokens: (string | undefined)[] = [];
    const expired: string[] = [];
    const job = searches.create({ userId, filters: FILTERS, portals: ["linkedin"], withRanking: false });
    const status = await runSearch(
      {
        ...deps([
          {
            id: "linkedin",
            search: async (_q, ctx) => {
              tokens.push(ctx.connection?.apifyToken);
              return { ok: false, error: { kind: "expired" }, partial: [] };
            },
          },
        ]),
        apifyTokenFor: (id) => (id === userId ? "apify_api_usuario" : undefined),
        onApifyExpired: (id) => expired.push(id),
      },
      job.id,
      new AbortController().signal,
    );
    assert.equal(status, "failed");
    assert.deepEqual(tokens, ["apify_api_usuario"]);
    assert.deepEqual(expired, [userId]);
    assert.match(searches.get(job.id)?.progress[0]?.error ?? "", /Apify rechazó tu token.*Conectar/);
  });

  it("si todos fallan la búsqueda queda 'failed'", async () => {
    const job = searches.create({ userId, filters: FILTERS, portals: ["occ"], withRanking: false });
    const status = await runSearch(
      deps([adapter("occ", () => Promise.reject(new Error("boom")))]),
      job.id,
      new AbortController().signal,
    );
    assert.equal(status, "failed");
    assert.equal(searches.get(job.id)?.progress[0]?.state, "failed");
  });

  it("fusiona duplicados entre portales, clasifica el inglés y aplica geografía, ventana y piso", async () => {
    const job = searches.create({
      userId,
      filters: { ...FILTERS, topics: ["java", "ia"], salaryFloor: 40_000 },
      portals: ["occ", "computrabajo"],
      withRanking: false,
    });
    await runSearch(
      deps([
        adapter("occ", (topic) =>
          ok(
            topic === "java"
              ? [
                  raw({ title: "Sr Desarrollador Java", company: "Acme S.A. de C.V." }),
                  raw({ title: "Java Monterrey", modality: "Presencial", location: "Monterrey, Nuevo León" }),
                  raw({ title: "Java viejo", publishedOn: "2026-09-01" }),
                  raw({ title: "Java barato", salary: "$20,000 - $25,000 Mensual" }),
                ]
              : [],
          ),
        ),
        adapter("computrabajo", () =>
          ok([
            raw({
              title: "Desarrollador Java",
              salary: "$45,000 Mensual",
              description: "Inglés avanzado (C1) indispensable",
            }),
          ]),
        ),
      ]),
      job.id,
      new AbortController().signal,
    );
    const rows = vacancies.list(job.id, { offset: 0, limit: 50 });
    assert.deepEqual(
      rows.map((r) => r.title),
      ["Desarrollador Java"],
    );
    const [row] = rows;
    assert.deepEqual(row?.portals, ["occ", "computrabajo"]);
    assert.equal(row?.english, "Inglés avanzado");
    assert.equal(row?.salary, "$45,000 Mensual");
    assert.equal(row?.topic, "java");
  });

  it("guarda resultados conforme llegan y muestra el avance de cada portal", async () => {
    const slow = deferred<PortalOutcome>();
    const job = searches.create({
      userId,
      filters: FILTERS,
      portals: ["occ", "computrabajo"],
      withRanking: false,
    });
    const run = runSearch(
      deps([adapter("occ", () => ok([raw()])), adapter("computrabajo", () => slow.promise)]),
      job.id,
      new AbortController().signal,
    );
    await flush();
    const mid = searches.get(job.id);
    assert.equal(mid?.status, "running");
    assert.deepEqual(
      mid?.progress.map((p) => p.state),
      ["ok", "running"],
    );
    assert.equal(vacancies.count(job.id), 1);
    slow.resolve({ ok: true, vacancies: [] });
    assert.equal(await run, "done");
  });

  it("cancelar avisa a los adaptadores y deja la búsqueda 'cancelled'", async () => {
    const seen: AbortSignal[] = [];
    const job = searches.create({ userId, filters: FILTERS, portals: ["occ"], withRanking: false });
    const controller = new AbortController();
    const run = runSearch(
      deps([
        adapter("occ", (_topic, signal) => {
          seen.push(signal);
          return new Promise((resolve) =>
            signal.addEventListener("abort", () =>
              resolve({ ok: false, error: { kind: "unknown", message: "Búsqueda cancelada" }, partial: [] }),
            ),
          );
        }),
      ]),
      job.id,
      controller.signal,
    );
    await flush();
    controller.abort();
    assert.equal(await run, "cancelled");
    assert.equal(seen[0]?.aborted, true);
    assert.equal(searches.get(job.id)?.status, "cancelled");
  });

  it("un portal que pasa de 150 s queda por tiempo agotado y conserva lo que ya encontró", async () => {
    let lateSignal: AbortSignal | undefined;
    const job = searches.create({
      userId,
      filters: { ...FILTERS, topics: ["java", "ia"] },
      portals: ["occ", "computrabajo"],
      withRanking: false,
    });
    const run = runSearch(
      deps([
        adapter("occ", (topic, signal) => {
          if (topic === "java") return ok([raw({ title: "Java rápido" })]);
          lateSignal = signal;
          return new Promise(() => {});
        }),
        adapter("computrabajo", () => ok([raw({ title: "Otro Java", company: "Beta" })])),
      ]),
      job.id,
      new AbortController().signal,
    );
    await flush();
    await clock.advance(PORTAL_TIMEOUT_MS - 1);
    assert.equal(searches.get(job.id)?.status, "running");
    await clock.advance(1);
    assert.equal(await run, "done_with_failures");
    assert.equal(PORTAL_TIMEOUT_MS, 150_000);
    assert.equal(lateSignal?.aborted, true, "detiene al adaptador");
    const occ = searches.get(job.id)?.progress.find((p) => p.id === "occ");
    assert.deepEqual([occ?.state, occ?.count], ["failed", 1]);
    assert.match(occ?.error ?? "", /tiempo agotado/i);
    assert.equal(vacancies.count(job.id), 2);
  });

  it("si la cuenta de Apify llegó a su límite del mes, lo dice, no marca la conexión caducada ni culpa al portal", async () => {
    const expired: string[] = [];
    const job = searches.create({ userId, filters: FILTERS, portals: ["linkedin"], withRanking: false });
    await runSearch(
      {
        ...deps([
          { id: "linkedin", search: async () => ({ ok: false, error: { kind: "quota" }, partial: [] }) },
        ]),
        apifyTokenFor: () => "apify_api_usuario",
        onApifyExpired: (id) => expired.push(id),
      },
      job.id,
      new AbortController().signal,
    );
    assert.deepEqual(expired, [], "el token está bien: no se pide reconectar");
    assert.match(
      searches.get(job.id)?.progress[0]?.error ?? "",
      /Tu cuenta de Apify llegó a su límite del mes.*se reinicie tu ciclo/,
    );
    assert.equal(
      Number(
        db.prepare("SELECT COUNT(*) AS n FROM portal_health_events WHERE portal_id = 'linkedin'").get()?.n,
      ),
      0,
      "no es una falla del portal",
    );
  });
});

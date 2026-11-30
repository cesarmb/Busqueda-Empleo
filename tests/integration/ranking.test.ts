import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import type { PortalAdapter } from "../../src/adapters/portals/types.js";
import type { SearchFilters } from "../../src/domain/filters.js";
import type { RankingOutcome, RankingProvider, RankingRequest } from "../../src/domain/ranking-provider.js";
import { CALL_TIMEOUT_MS, type RankDeps, rankSearch } from "../../src/jobs/rank-search.js";
import { runSearch } from "../../src/jobs/run-search.js";
import type { Database } from "../../src/storage/db.js";
import { createConnectionsRepo } from "../../src/storage/repositories/connections.js";
import { createConsentsRepo } from "../../src/storage/repositories/consents.js";
import { createCvsRepo } from "../../src/storage/repositories/cvs.js";
import { createHealthRepo } from "../../src/storage/repositories/health.js";
import { createPortalsRepo } from "../../src/storage/repositories/portals.js";
import { createSearchesRepo } from "../../src/storage/repositories/searches.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { createVacanciesRepo } from "../../src/storage/repositories/vacancies.js";
import { registerSearchRoutes } from "../../src/web/handlers/search.js";
import { createRouter } from "../../src/web/router.js";
import { createSessionStore, SESSION_COOKIE } from "../../src/web/session.js";
import { appRequest, cookieFrom } from "../helpers/app.js";
import { freshDb } from "../helpers/db.js";
import {
  FakeClock,
  FakeHttpClient,
  FakeRandom,
  ManualClock,
  SequentialIdGenerator,
} from "../helpers/fakes.js";

const FILTERS: SearchFilters = {
  topics: ["java"],
  windowDays: 30,
  modalities: ["remote"],
  location: "Ciudad de México",
  salaryFloor: null,
};
const PDF = new Uint8Array(Buffer.from("%PDF-1.7 cv"));

/** Proveedor falso: puntaje = número del título; registra cada llamada. */
function fakeProvider(outcomes: (RankingOutcome | "score" | "drop-last-two")[] = ["score"]) {
  const calls: { apiKey: string; request: RankingRequest }[] = [];
  const provider: RankingProvider = {
    id: "anthropic",
    validateKey: async () => true,
    async rank({ apiKey }, request) {
      calls.push({ apiKey, request });
      const next = outcomes.length > 1 ? outcomes.shift() : outcomes[0];
      const scored = request.vacancies.map((v) => ({
        vacancyId: v.id,
        score: Number(v.title.replace(/\D/g, "")) % 101,
        why: `Razón ${v.title}`,
        source: v.description === null ? ("card" as const) : ("description" as const),
      }));
      // Como hizo Claude en el sitio real: responde, pero deja fuera algunas vacantes del lote.
      if (next === "drop-last-two")
        return { ok: false, error: "invalid_output", partial: scored.slice(0, -2) };
      if (next !== "score" && next !== undefined) return next;
      return { ok: true, rankings: scored };
    },
  };
  return { provider, calls };
}

describe("ranking de punta a punta", () => {
  let db: Database;
  let clock: ManualClock;
  let ids: SequentialIdGenerator;
  let userId: string;

  beforeEach(() => {
    db = freshDb();
    clock = new ManualClock();
    ids = new SequentialIdGenerator();
    userId = createUsersRepo(db, clock, ids).create({ email: "a@b.mx", name: "Ana", role: "user" }).id;
  });

  function world(provider: RankingProvider, titles = ["Java 10", "Java 90", "Java 50"]) {
    const cipher = createCipher(Buffer.alloc(32, 3), new FakeRandom());
    const searches = createSearchesRepo(db, clock, ids);
    const vacancies = createVacanciesRepo(db, ids);
    const cvs = createCvsRepo(db, clock, cipher);
    const consents = createConsentsRepo(db, clock, ids);
    const connections = createConnectionsRepo(db, clock, ids, cipher);
    // Reloj propio del ranking: las esperas entre reintentos se resuelven al instante y quedan registradas.
    const rankClock = new FakeClock();
    const rankDeps: RankDeps = {
      clock: rankClock,
      searches,
      vacancies,
      cvs,
      consents,
      connections,
      providers: new Map([[provider.id, provider]]),
    };
    const adapter: PortalAdapter = {
      id: "computrabajo",
      search: async () => ({
        ok: true,
        vacancies: titles.map((title, i) => ({
          title,
          company: `Empresa ${i}`,
          link: `https://example.com/${i}`,
          location: "Remoto",
          modality: "Remoto" as const,
          salary: null,
          publishedOn: "2026-11-20",
          publishedApprox: false,
          description: i === 0 ? null : "Spring Boot",
          applicants: null,
        })),
      }),
    };
    const run = (jobId: string) =>
      runSearch(
        {
          searches,
          vacancies,
          health: createHealthRepo(db, clock, ids),
          adapters: new Map([[adapter.id, adapter]]),
          isPortalActive: () => true,
          http: new FakeHttpClient(),
          clock,
          rank: (id, signal) => rankSearch(rankDeps, id, signal),
        },
        jobId,
        new AbortController().signal,
      );
    const create = () => {
      const plan = rankingPlanFor();
      return searches.create({
        userId,
        filters: FILTERS,
        portals: ["computrabajo"],
        withRanking: plan !== null,
        rankingProvider: plan,
      });
    };
    const rankingPlanFor = () => connections.preferredAi(userId)?.provider ?? null;
    return { searches, vacancies, cvs, consents, connections, rankDeps, rankClock, run, create };
  }

  function ready(w: ReturnType<typeof world>) {
    w.cvs.save(userId, "cv.pdf", PDF);
    w.connections.saveAiKey(userId, "anthropic", "sk-ant-usuario-1234");
    w.consents.grant(userId, "anthropic", "v1");
  }

  it("con CV, proveedor preferido y consentimiento la búsqueda termina rankeada y ordenada por puntaje", async () => {
    const { provider, calls } = fakeProvider();
    const w = world(provider);
    ready(w);
    const job = w.create();
    assert.equal(w.searches.get(job.id)?.rankingStatus, "pending");
    await w.run(job.id);

    const saved = w.searches.get(job.id);
    assert.equal(saved?.rankingStatus, "done");
    assert.equal(saved?.rankingProvider, "anthropic");
    assert.equal(calls[0]?.apiKey, "sk-ant-usuario-1234");
    assert.deepEqual(calls[0]?.request.cvPdf, PDF);
    const byTitle = new Map(w.vacancies.all(job.id).map((v) => [v.title, v]));
    assert.deepEqual(
      ["Java 90", "Java 50", "Java 10"].map((t) => [byTitle.get(t)?.rank, byTitle.get(t)?.score]),
      [
        [1, 90],
        [2, 50],
        [3, 10],
      ],
    );
    assert.equal(byTitle.get("Java 10")?.scoreSource, "card");
    assert.equal(byTitle.get("Java 90")?.why, "Razón Java 90");

    // La pantalla muestra Ranking, Puntaje y Por qué, ordenada por puntaje.
    const sessions = createSessionStore({
      db,
      clock,
      random: new FakeRandom(),
      users: createUsersRepo(db, clock, ids),
      secureCookies: false,
    });
    const router = createRouter({
      resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
    });
    registerSearchRoutes(router, {
      searches: w.searches,
      vacancies: w.vacancies,
      portals: createPortalsRepo(db),
      queue: { kick: () => {}, cancel: () => true },
      clock,
      rankingFor: () => null,
      rerank: async () => {},
    });
    const cookie = cookieFrom(sessions.create(userId).setCookie);
    const body = String((await router.handle(appRequest("GET", `/search/${job.id}`, { cookie }))).body);
    assert.match(body, /<th[^>]*>Ranking<\/th><th[^>]*>Puntaje<\/th>/);
    assert.match(body, /<th>Por qué<\/th>/);
    assert.ok(body.indexOf("Java 90") < body.indexOf("Java 50"));
    assert.ok(body.indexOf("Java 50") < body.indexOf("Java 10"));
  });

  it("manda las vacantes en lotes de 50", async () => {
    const { provider, calls } = fakeProvider();
    const w = world(
      provider,
      Array.from({ length: 120 }, (_, i) => `Java ${i}`),
    );
    ready(w);
    await w.run(w.create().id);
    assert.deepEqual(
      calls.map((c) => c.request.vacancies.length),
      [50, 50, 20],
    );
  });

  it("si el proveedor deja fuera vacantes, pide otra vez solo las que faltan y completa el ranking", async () => {
    const { provider, calls } = fakeProvider(["drop-last-two", "score"]);
    const w = world(
      provider,
      Array.from({ length: 10 }, (_, i) => `Java ${i}`),
    );
    ready(w);
    const job = w.create();
    await w.run(job.id);
    assert.deepEqual(
      calls.map((c) => c.request.vacancies.length),
      [10, 2],
      "el segundo pedido lleva solo las 2 que faltaron",
    );
    assert.equal(w.searches.get(job.id)?.rankingStatus, "done");
    const ranks = w.vacancies.all(job.id).map((v) => v.rank);
    assert.ok(
      ranks.every((r) => r !== null),
      "todas quedan con ranking",
    );
    assert.deepEqual(
      [...ranks].sort((a, b) => (a ?? 0) - (b ?? 0)),
      Array.from({ length: 10 }, (_, i) => i + 1),
    );
  });

  it("si sigue faltando algo tras los reintentos, el ranking queda fallido", async () => {
    const { provider, calls } = fakeProvider(["drop-last-two"]);
    const w = world(provider);
    ready(w);
    const job = w.create();
    await w.run(job.id);
    assert.equal(w.searches.get(job.id)?.rankingStatus, "failed");
    assert.ok(calls.length <= 3, `reintentos acotados: ${calls.length} llamadas`);
  });

  for (const [name, setup] of [
    [
      "sin consentimiento",
      (w: ReturnType<typeof world>) => {
        w.cvs.save(userId, "cv.pdf", PDF);
        w.connections.saveAiKey(userId, "anthropic", "sk-ant-1234");
      },
    ],
    [
      "sin CV",
      (w: ReturnType<typeof world>) => {
        w.connections.saveAiKey(userId, "anthropic", "sk-ant-1234");
        w.consents.grant(userId, "anthropic", "v1");
      },
    ],
    [
      "sin proveedor conectado",
      (w: ReturnType<typeof world>) => {
        w.cvs.save(userId, "cv.pdf", PDF);
        w.consents.grant(userId, "anthropic", "v1");
      },
    ],
  ] as const) {
    it(`${name} no se llama al proveedor y la búsqueda queda sin ranking`, async () => {
      const { provider, calls } = fakeProvider();
      const w = world(provider);
      setup(w);
      const job = w.searches.create({
        userId,
        filters: FILTERS,
        portals: ["computrabajo"],
        withRanking: true,
        rankingProvider: "anthropic",
      });
      await w.run(job.id);
      assert.equal(calls.length, 0);
      assert.equal(w.searches.get(job.id)?.rankingStatus, "none");
      assert.ok(w.vacancies.all(job.id).every((v) => v.score === null));
    });
  }

  it("si el proveedor está saturado, espera y reintenta el mismo lote antes de darse por vencido", async () => {
    const busy = { ok: false, error: "unavailable" } as const;
    const { provider, calls } = fakeProvider([busy, "score"]);
    const w = world(provider);
    ready(w);
    const job = w.create();
    await w.run(job.id);
    assert.equal(w.searches.get(job.id)?.rankingStatus, "done", "el segundo intento sale bien");
    assert.equal(calls.length, 2);
    assert.deepEqual(w.rankClock.sleeps, [5_000]);
  });

  it("el límite por llamada da tiempo a Gemini y queda bajo los 5 minutos que Node espera la respuesta", () => {
    // Visto en Fly.io: Gemini tardó más de 2 minutos en un lote de 50 y un límite de 2 minutos lo cortaba siempre.
    assert.ok(CALL_TIMEOUT_MS >= 4 * 60_000, `${CALL_TIMEOUT_MS}`);
    assert.ok(CALL_TIMEOUT_MS < 5 * 60_000, `${CALL_TIMEOUT_MS}`);
  });

  it("una llamada que el proveedor deja colgada se corta por tiempo y se reintenta", async () => {
    // Visto con Gemini saturado: la petición quedó abierta minutos sin responder y el ranking seguía "en proceso".
    const { provider: scorer } = fakeProvider(["score"]);
    let calls = 0;
    let hangNext = false;
    let firstAborted = false;
    const hanging: RankingProvider = {
      ...scorer,
      rank(apiKey, request, signal) {
        calls += 1;
        if (!hangNext) return scorer.rank(apiKey, request, signal);
        hangNext = false;
        // Ignora la señal a propósito: el corte no debe depender de que el proveedor la respete.
        signal.addEventListener("abort", () => {
          firstAborted = true;
        });
        return new Promise(() => {});
      },
    };
    const w = world(hanging);
    ready(w);
    const job = w.create();
    await w.run(job.id);
    calls = 0;
    hangNext = true;
    const status = await rankSearch(
      { ...w.rankDeps, callTimeoutMs: 20 },
      job.id,
      new AbortController().signal,
    );
    assert.equal(status, "done");
    assert.equal(calls, 2, "el intento colgado y un reintento");
    assert.equal(firstAborted, true, "se avisa al proveedor que cancele la petición colgada");
    assert.deepEqual(w.rankClock.sleeps, [5_000]);
  });

  it("un error del proveedor que persiste tras los reintentos deja el ranking fallido y 'rerank' lo recalcula", async () => {
    const busy = { ok: false, error: "unavailable" } as const;
    const { provider, calls } = fakeProvider([busy, busy, busy, "score"]);
    const w = world(provider);
    ready(w);
    const job = w.create();
    await w.run(job.id);
    const failed = w.searches.get(job.id);
    assert.equal(failed?.status, "done");
    assert.equal(failed?.rankingStatus, "failed");
    assert.match(failed?.rankingError ?? "", /no respondió/);
    assert.equal(calls.length, 3, "el intento y dos reintentos");
    assert.deepEqual(w.rankClock.sleeps, [5_000, 15_000]);

    assert.equal(await rankSearch(w.rankDeps, job.id, new AbortController().signal), "done");
    assert.equal(calls.length, 4);
    const done = w.searches.get(job.id);
    assert.equal(done?.rankingStatus, "done");
    assert.equal(done?.rankingError, null);
  });

  it("los errores que esperar no arregla (llave, saldo, modelo) no se reintentan", async () => {
    for (const error of ["no_credit", "model_unavailable"] as const) {
      const { provider, calls } = fakeProvider([{ ok: false, error }, "score"]);
      const w = world(provider);
      ready(w);
      const job = w.create();
      await w.run(job.id);
      assert.equal(w.searches.get(job.id)?.rankingStatus, "failed", error);
      assert.equal(calls.length, 1, error);
      assert.deepEqual(w.rankClock.sleeps, [], error);
    }
  });

  describe("avance guardado por lote", () => {
    const busy = { ok: false, error: "unavailable" } as const;
    const titles = Array.from({ length: 120 }, (_, i) => `Java ${i + 1}`);
    const scored = (w: ReturnType<typeof world>, jobId: string) =>
      w.vacancies.all(jobId).filter((v) => v.score !== null);

    it("si un lote falla, los lotes que ya salieron bien quedan guardados y el mensaje lo dice", async () => {
      // Visto con Gemini en Fly.io: fallaba el tercer lote y se perdían los dos primeros (y la cuota gastada).
      const { provider } = fakeProvider(["score", busy, busy, busy]);
      const w = world(provider, titles);
      ready(w);
      const job = w.create();
      await w.run(job.id);
      const failed = w.searches.get(job.id);
      assert.equal(failed?.rankingStatus, "failed");
      assert.equal(scored(w, job.id).length, 50, "el primer lote de 50 se guardó");
      assert.match(failed?.rankingError ?? "", /50 de 120/);
      assert.match(failed?.rankingError ?? "", /solo las que faltan/);
    });

    it("al recalcular un ranking fallido con el mismo proveedor solo pide las vacantes que faltan", async () => {
      const { provider, calls } = fakeProvider(["score", busy, busy, busy, "score"]);
      const w = world(provider, titles);
      ready(w);
      const job = w.create();
      await w.run(job.id);
      const before = calls.length;
      assert.equal(
        await rankSearch(w.rankDeps, job.id, new AbortController().signal, { resume: true }),
        "done",
      );
      const sent = calls.slice(before).flatMap((c) => c.request.vacancies.map((v) => v.id));
      assert.equal(sent.length, 70, "solo las 70 sin puntaje");
      const all = w.vacancies.all(job.id);
      assert.ok(all.every((v) => v.score !== null && v.rank !== null));
      assert.deepEqual(
        all.map((v) => v.rank).sort((a, b) => (a ?? 0) - (b ?? 0)),
        Array.from({ length: 120 }, (_, i) => i + 1),
        "el ranking final cubre las 120 sin repetir lugares",
      );
    });

    it("sin reanudar (ranking terminado u otro proveedor) se vuelven a pedir todas", async () => {
      const { provider, calls } = fakeProvider(["score"]);
      const w = world(provider, titles);
      ready(w);
      const job = w.create();
      await w.run(job.id);
      const before = calls.length;
      assert.equal(await rankSearch(w.rankDeps, job.id, new AbortController().signal), "done");
      const sent = calls.slice(before).flatMap((c) => c.request.vacancies);
      assert.equal(sent.length, 120);
    });
  });

  it("'invalid_key' marca la conexión como caducada y pide reconectarla en Conectar", async () => {
    const { provider } = fakeProvider([{ ok: false, error: "invalid_key" }]);
    const w = world(provider);
    ready(w);
    const job = w.create();
    await w.run(job.id);
    assert.equal(w.searches.get(job.id)?.rankingStatus, "failed");
    assert.match(w.searches.get(job.id)?.rankingError ?? "", /Conectar/);
    assert.equal(w.connections.status(userId, "ai_anthropic"), "expired");
    assert.equal(w.connections.preferredAi(userId), undefined, "una llave caducada no se usa");
  });

  it("POST /search/:id/rerank recalcula si falló y responde 409 si no hay consentimiento vigente", async () => {
    const { provider } = fakeProvider();
    const w = world(provider);
    ready(w);
    const job = w.create();
    w.searches.setStatus(job.id, "running");
    w.searches.setStatus(job.id, "done");
    w.searches.setRanking(job.id, "failed", "anthropic", "falló");
    const reranked: string[] = [];
    const resumes: boolean[] = [];
    const sessions = createSessionStore({
      db,
      clock,
      random: new FakeRandom(),
      users: createUsersRepo(db, clock, ids),
      secureCookies: false,
    });
    const router = createRouter({
      resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
    });
    registerSearchRoutes(router, {
      searches: w.searches,
      vacancies: w.vacancies,
      portals: createPortalsRepo(db),
      queue: { kick: () => {}, cancel: () => true },
      clock,
      rankingFor: (id) => (w.consents.active(id, "anthropic") === undefined ? null : "anthropic"),
      rerank: async (id, options) => {
        reranked.push(id);
        resumes.push(options.resume);
      },
    });
    const s = sessions.create(userId);
    const req = () =>
      appRequest("POST", `/search/${job.id}/rerank`, {
        cookie: cookieFrom(s.setCookie),
        form: { _csrf: s.csrfToken },
      });
    const res = await router.handle(req());
    assert.equal(res.status, 303);
    assert.deepEqual(reranked, [job.id]);
    assert.equal(w.searches.get(job.id)?.rankingStatus, "pending");
    assert.deepEqual(resumes, [true], "falló con el mismo proveedor: reanuda");

    // Si falló con otro proveedor, se recalcula todo para no mezclar puntajes de modelos distintos.
    w.searches.setRanking(job.id, "failed", "gemini", "falló");
    await router.handle(req());
    assert.deepEqual(resumes, [true, false]);

    w.searches.setRanking(job.id, "failed", "anthropic", "falló");
    w.consents.revoke(userId, "anthropic");
    assert.equal((await router.handle(req())).status, 409);
    assert.deepEqual(reranked, [job.id, job.id]);
  });
});

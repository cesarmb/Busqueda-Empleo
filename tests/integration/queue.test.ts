import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { SearchFilters } from "../../src/domain/filters.js";
import type { SearchStatus } from "../../src/domain/search-job.js";
import { createSearchQueue, MAX_RUNNING } from "../../src/jobs/queue.js";
import { createSearchesRepo, type SearchesRepo } from "../../src/storage/repositories/searches.js";
import { createUsersRepo, type UsersRepo } from "../../src/storage/repositories/users.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, flush, SequentialIdGenerator } from "../helpers/fakes.js";

const FILTERS: SearchFilters = {
  topics: ["java"],
  windowDays: 30,
  modalities: ["remote"],
  location: "Ciudad de México",
  salaryFloor: null,
};

describe("cola de búsquedas", () => {
  let searches: SearchesRepo;
  let users: UsersRepo;
  let pending: Map<string, { resolve: (s: SearchStatus) => void; signal: AbortSignal }>;

  beforeEach(() => {
    const db = freshDb();
    const clock = new FakeClock();
    const ids = new SequentialIdGenerator();
    users = createUsersRepo(db, clock, ids);
    searches = createSearchesRepo(db, clock, ids);
    pending = new Map();
  });

  function queue() {
    return createSearchQueue({
      searches,
      run: (jobId, signal) => {
        searches.setStatus(jobId, "running");
        return new Promise<SearchStatus>((resolve) => {
          pending.set(jobId, {
            signal,
            resolve: (s) => {
              searches.setStatus(jobId, s);
              resolve(s);
            },
          });
          signal.addEventListener("abort", () => {
            searches.setStatus(jobId, "cancelled");
            resolve("cancelled");
          });
        });
      },
    });
  }

  function newJob(userId: string) {
    return searches.create({ userId, filters: FILTERS, portals: ["occ"], withRanking: false });
  }

  function user(n: number) {
    return users.create({ email: `u${n}@b.mx`, name: `U${n}`, role: "user" }).id;
  }

  it("corre como máximo 4 búsquedas en total y 2 por usuario", async () => {
    const q = queue();
    const [a, b, c] = [user(1), user(2), user(3)];
    const jobs = [newJob(a), newJob(a), newJob(b), newJob(b), newJob(c), newJob(c)];
    q.kick();
    await flush();
    assert.equal(MAX_RUNNING, 4);
    assert.equal(pending.size, 4);
    assert.deepEqual(
      jobs.map((j) => searches.get(j.id)?.status),
      ["running", "running", "running", "running", "queued", "queued"],
    );
    pending.get(jobs[0]?.id ?? "")?.resolve("done");
    await flush();
    assert.equal(searches.get(jobs[4]?.id ?? "")?.status, "running", "toma la siguiente al liberar un lugar");
    assert.equal(searches.get(jobs[5]?.id ?? "")?.status, "queued");
  });

  it("no corre más de 2 de un mismo usuario aunque haya lugar", async () => {
    const q = queue();
    const a = user(1);
    const first = newJob(a);
    const second = newJob(a);
    q.kick();
    await flush();
    // Una tercera creada a mano (la ruta lo impide) espera su turno.
    const third = newJob(a);
    q.kick();
    await flush();
    assert.deepEqual(
      [first, second, third].map((j) => searches.get(j.id)?.status),
      ["running", "running", "queued"],
    );
  });

  it("al reiniciar reanuda las búsquedas que quedaron 'running'", async () => {
    const a = user(1);
    const job = newJob(a);
    searches.setStatus(job.id, "running");
    const q = queue();
    q.start();
    await flush();
    assert.ok(pending.has(job.id));
  });

  it("al reiniciar, un ranking que quedó a medias en una búsqueda terminada pasa a fallido para poder recalcularlo", async () => {
    const a = user(1);
    const finished = newJob(a);
    searches.setStatus(finished.id, "done");
    searches.setRanking(finished.id, "pending", "gemini", null);
    const resumed = newJob(a);
    searches.setStatus(resumed.id, "running");
    searches.setRanking(resumed.id, "pending", "gemini", null);
    queue().start();
    await flush();
    const stuck = searches.get(finished.id);
    assert.equal(stuck?.rankingStatus, "failed");
    assert.match(stuck?.rankingError ?? "", /se interrumpió/i);
    assert.equal(searches.get(resumed.id)?.rankingStatus, "pending", "la que se reanuda calcula su ranking");
  });

  it("cancela una búsqueda en curso o en espera", async () => {
    const q = queue();
    const a = user(1);
    const b = user(2);
    const running = newJob(a);
    q.kick();
    await flush();
    const filler = [newJob(b), newJob(b), newJob(user(3))];
    q.kick();
    await flush();
    const waiting = newJob(user(4));
    q.kick();
    assert.equal(q.cancel(running.id), true);
    assert.equal(pending.get(running.id)?.signal.aborted, true);
    assert.equal(q.cancel(waiting.id), true);
    await flush();
    assert.equal(searches.get(running.id)?.status, "cancelled");
    assert.equal(searches.get(waiting.id)?.status, "cancelled");
    assert.equal(q.cancel(running.id), false, "ya terminó");
    assert.equal(filler.length, 3);
  });

  it("la búsqueda sigue aunque el usuario cierre sesión: la cola no depende de la sesión", async () => {
    const q = queue();
    const job = newJob(user(1));
    q.kick();
    await flush();
    pending.get(job.id)?.resolve("done");
    await q.idle();
    assert.equal(searches.get(job.id)?.status, "done");
  });

  it("si la ejecución lanza un error la búsqueda queda 'failed' y la cola sigue", async () => {
    const q = createSearchQueue({
      searches,
      run: () => Promise.reject(new Error("boom")),
    });
    const job = newJob(user(1));
    q.kick();
    await q.idle();
    assert.equal(searches.get(job.id)?.status, "failed");
  });
});

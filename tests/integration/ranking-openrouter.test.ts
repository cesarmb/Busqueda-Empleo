// 004, historia 2: el ranking de punta a punta con OpenRouter, sobre el adaptador real y un OpenRouter falso.
// SC-005: 50 vacantes terminan todas puntuadas; sin consentimiento no sale nada; los errores llegan con su mensaje.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createOpenRouterProvider } from "../../src/adapters/ai/openrouter.js";
import { createCipher } from "../../src/adapters/crypto.js";
import type { PortalAdapter } from "../../src/adapters/portals/types.js";
import type { HttpRequest, HttpResponse } from "../../src/domain/ports.js";
import { type RankDeps, rankSearch } from "../../src/jobs/rank-search.js";
import { runSearch } from "../../src/jobs/run-search.js";
import type { Database } from "../../src/storage/db.js";
import { createConnectionsRepo } from "../../src/storage/repositories/connections.js";
import { createConsentsRepo } from "../../src/storage/repositories/consents.js";
import { createCvsRepo } from "../../src/storage/repositories/cvs.js";
import { createHealthRepo } from "../../src/storage/repositories/health.js";
import { createSearchesRepo } from "../../src/storage/repositories/searches.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { createVacanciesRepo } from "../../src/storage/repositories/vacancies.js";
import { freshDb } from "../helpers/db.js";
import {
  FakeClock,
  FakeHttpClient,
  FakeRandom,
  ManualClock,
  response,
  SequentialIdGenerator,
} from "../helpers/fakes.js";
import { fixtureText } from "../helpers/fixture.js";

const BASE = "https://openrouter.ai/api/v1";
const CHAT = `${BASE}/chat/completions`;
const fx = (name: string, status = 200) => response(status, fixtureText(`openrouter/${name}.json`));

/** OpenRouter falso que puntúa cada vacante del lote con el número de su título. */
function scoreAll(req: HttpRequest): HttpResponse {
  const body = JSON.parse(req.body ?? "{}");
  const text: string = body.messages[0].content[1].text;
  const rankings = text
    .split("\n")
    .filter((l) => l.startsWith("{"))
    .map((l) => JSON.parse(l) as { id: string; title: string; source: string })
    .map((v) => ({
      vacancyId: v.id,
      score: Number(v.title.replace(/\D/g, "")) % 101,
      why: `Razón ${v.title}`,
      source: v.source,
    }));
  return response(
    200,
    JSON.stringify({
      id: "gen",
      choices: [
        { finish_reason: "stop", message: { role: "assistant", content: JSON.stringify({ rankings }) } },
      ],
    }),
  );
}

describe("ranking con OpenRouter de punta a punta", () => {
  let db: Database;
  let userId: string;
  const clock = new ManualClock();
  const ids = new SequentialIdGenerator();

  beforeEach(() => {
    db = freshDb();
    userId = createUsersRepo(db, clock, ids).create({
      email: `a${ids.next()}@b.mx`,
      name: "Ana",
      role: "user",
    }).id;
  });

  function world(chat: HttpResponse | ((req: HttpRequest) => HttpResponse), count = 50) {
    const http = new FakeHttpClient()
      .on(`${BASE}/endpoints/zdr`, fx("zdr"))
      .on(`${BASE}/models/acme/lector-1/endpoints`, fx("endpoints-ok"))
      .on(CHAT, typeof chat === "function" ? chat : () => chat);
    const cipher = createCipher(Buffer.alloc(32, 3), new FakeRandom());
    const searches = createSearchesRepo(db, clock, ids);
    const vacancies = createVacanciesRepo(db, ids);
    const cvs = createCvsRepo(db, clock, cipher);
    const consents = createConsentsRepo(db, clock, ids);
    const connections = createConnectionsRepo(db, clock, ids, cipher);
    const rankClock = new FakeClock();
    const provider = createOpenRouterProvider({ http, clock: rankClock, siteUrl: "https://empleo.example/" });
    const rankDeps: RankDeps = {
      clock: rankClock,
      searches,
      vacancies,
      cvs,
      consents,
      connections,
      providers: new Map([["openrouter", provider]]),
    };
    const adapter: PortalAdapter = {
      id: "computrabajo",
      search: async () => ({
        ok: true,
        vacancies: Array.from({ length: count }, (_, i) => ({
          title: `Java ${i + 1}`,
          company: `Empresa ${i}`,
          link: `https://example.com/${i}`,
          location: "Remoto",
          modality: "Remoto" as const,
          salary: null,
          publishedOn: "2026-11-20",
          publishedApprox: false,
          description: "Spring Boot",
          applicants: null,
        })),
      }),
    };
    const run = async () => {
      const job = searches.create({
        userId,
        filters: {
          topics: ["java"],
          windowDays: 30,
          modalities: ["remote"],
          location: "",
          salaryFloor: null,
        },
        portals: ["computrabajo"],
        withRanking: true,
        rankingProvider: "openrouter",
      });
      await runSearch(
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
        job.id,
        new AbortController().signal,
      );
      return { job: searches.get(job.id), all: vacancies.all(job.id) };
    };
    const ready = (consent = true) => {
      cvs.save(userId, "cv.pdf", new Uint8Array(Buffer.from("%PDF-1.7 cv")));
      connections.saveAiKey(userId, "openrouter", "sk-or-v1-usuario", "acme/lector-1");
      if (consent) consents.grant(userId, "openrouter", "2026-11-30.1");
    };
    return { http, run, ready };
  }

  it("50 vacantes terminan todas puntuadas con el modelo de la persona (SC-005)", async () => {
    const w = world(scoreAll);
    w.ready();
    const { job, all } = await w.run();
    assert.equal(job?.rankingStatus, "done");
    assert.equal(job?.rankingProvider, "openrouter");
    assert.equal(all.length, 50);
    assert.ok(all.every((v) => v.score !== null && v.rank !== null));
    const chats = w.http.requests.filter((r) => r.url === CHAT);
    assert.ok(chats.length >= 1);
    for (const r of chats) assert.equal(JSON.parse(r.body ?? "{}").model, "acme/lector-1");
  });

  it("sin el consentimiento del CV para OpenRouter no sale ninguna petición", async () => {
    const w = world(scoreAll);
    w.ready(false);
    const { job } = await w.run();
    assert.equal(job?.rankingStatus, "none");
    assert.equal(w.http.requests.length, 0);
  });

  it("sin saldo, la búsqueda queda sin ranking con el mensaje de OpenRouter", async () => {
    const w = world(fx("error-402", 402), 3);
    w.ready();
    const { job } = await w.run();
    assert.equal(job?.rankingStatus, "failed");
    assert.match(job?.rankingError ?? "", /OpenRouter no tiene saldo o cuota/);
  });
});

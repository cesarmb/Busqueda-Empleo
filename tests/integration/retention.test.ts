import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { purgeExpired, RETENTION_DAYS } from "../../src/jobs/retention.js";
import type { Database } from "../../src/storage/db.js";
import { createAuditRepo } from "../../src/storage/repositories/audit.js";
import { createExportsRepo } from "../../src/storage/repositories/exports.js";
import { createHealthRepo } from "../../src/storage/repositories/health.js";
import { createSearchesRepo } from "../../src/storage/repositories/searches.js";
import { createStudioDraftsRepo } from "../../src/storage/repositories/studio-drafts.js";
import { createStudioEngagersRepo } from "../../src/storage/repositories/studio-engagers.js";
import { createStudioInteractionsRepo } from "../../src/storage/repositories/studio-interactions.js";
import { createStudioMetricsRepo } from "../../src/storage/repositories/studio-metrics.js";
import { createStudioReceivedRepo } from "../../src/storage/repositories/studio-received.js";
import { createStudioStoriesRepo } from "../../src/storage/repositories/studio-stories.js";
import { createStudioVoicesRepo } from "../../src/storage/repositories/studio-voices.js";
import { createStudioWeeksRepo } from "../../src/storage/repositories/studio-weeks.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { createVacanciesRepo } from "../../src/storage/repositories/vacancies.js";
import { createSessionStore } from "../../src/web/session.js";
import { FILTERS } from "../helpers/admin.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

const DAY = 86_400_000;

function count(db: Database, table: string): number {
  return Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n);
}

function vacancy(title: string) {
  return {
    title,
    company: "Acme",
    link: `https://example.com/${title}`,
    modality: "Remoto" as const,
    location: "México",
    salary: null,
    publishedOn: "2026-10-01",
    publishedApprox: false,
    topic: "java",
    english: "No especifica",
    portals: ["occ" as const],
    applicants: null,
    description: null,
  };
}

describe("purga diaria", () => {
  it("borra búsquedas, vacantes, exportaciones y eventos de salud de más de 30 días; conserva lo reciente y la auditoría", () => {
    assert.equal(RETENTION_DAYS, 30);
    const db = freshDb();
    const clock = new FakeClock("2026-10-01T12:00:00.000Z");
    const ids = new SequentialIdGenerator();
    const users = createUsersRepo(db, clock, ids);
    const searches = createSearchesRepo(db, clock, ids);
    const vacancies = createVacanciesRepo(db, ids);
    const exports = createExportsRepo(db, clock, ids);
    const health = createHealthRepo(db, clock, ids);
    const audit = createAuditRepo(db, clock, ids);
    const ana = users.create({ email: "ana@b.mx", name: "Ana", role: "user" });

    // Hace 31 días: todo esto se borra, salvo la auditoría.
    const old = searches.create({ userId: ana.id, filters: FILTERS, portals: ["occ"], withRanking: false });
    searches.setStatus(old.id, "done");
    vacancies.merge(old.id, [vacancy("vieja")]);
    exports.record(old.id, ana.id, "xlsx", null);
    health.record("occ", false, "El portal no respondió a tiempo");
    audit.record({ actorUserId: null, action: "user_created", target: ana.id });

    clock.advance(31 * DAY);
    // Recientes: se conservan.
    const recent = searches.create({
      userId: ana.id,
      filters: FILTERS,
      portals: ["occ"],
      withRanking: false,
    });
    vacancies.merge(recent.id, [vacancy("nueva")]);
    exports.record(recent.id, ana.id, "xlsx", null);
    health.record("occ", true, null);

    const result = purgeExpired(db, clock.now());
    assert.deepEqual(result, {
      searches: 1,
      healthEvents: 1,
      sessions: 0,
      oauthStates: 0,
      studioWeeks: 0,
      studioDrafts: 0,
      studioInteractions: 0,
      studioReceived: 0,
      studioEngagers: 0,
    });
    assert.equal(count(db, "search_jobs"), 1);
    assert.equal(count(db, "vacancies"), 1);
    assert.equal(count(db, "exports"), 1);
    assert.equal(count(db, "portal_health_events"), 1);
    assert.equal(count(db, "audit_log"), 1, "la auditoría se conserva al menos 1 año");
  });

  it("no borra una búsqueda vieja que sigue en curso", () => {
    const db = freshDb();
    const clock = new FakeClock("2026-10-01T12:00:00.000Z");
    const ids = new SequentialIdGenerator();
    const ana = createUsersRepo(db, clock, ids).create({ email: "ana@b.mx", name: "Ana", role: "user" });
    const searches = createSearchesRepo(db, clock, ids);
    const job = searches.create({ userId: ana.id, filters: FILTERS, portals: ["occ"], withRanking: false });
    searches.setStatus(job.id, "running");
    clock.advance(31 * DAY);
    assert.equal(purgeExpired(db, clock.now()).searches, 0);
  });

  it("borra sesiones vencidas por inactividad y estados de OAuth caducados", () => {
    const db = freshDb();
    const clock = new FakeClock("2026-11-27T12:00:00.000Z");
    const ids = new SequentialIdGenerator();
    const users = createUsersRepo(db, clock, ids);
    const sessions = createSessionStore({ db, clock, random: new FakeRandom(), users, secureCookies: false });
    const ana = users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
    sessions.create(ana.id);
    db.prepare(
      "INSERT INTO oauth_states (state, code_verifier, purpose, user_id, expires_at) VALUES (?, ?, ?, ?, ?)",
    ).run("viejo", new Uint8Array([1]), "login", null, "2026-11-27T12:10:00.000Z");
    clock.advance(29 * 60_000);
    sessions.create(ana.id);
    clock.advance(2 * 60_000);
    assert.deepEqual(purgeExpired(db, clock.now()), {
      searches: 0,
      healthEvents: 0,
      sessions: 1,
      oauthStates: 1,
      studioWeeks: 0,
      studioDrafts: 0,
      studioInteractions: 0,
      studioReceived: 0,
      studioEngagers: 0,
    });
    assert.equal(count(db, "sessions"), 1);
  });

  it("borra planes y borradores no aprobados 90 días después de su semana; conserva aprobados, voz e historias (FR-027a)", () => {
    const db = freshDb();
    const clock = new FakeClock("2026-08-03T18:00:00.000Z");
    const ids = new SequentialIdGenerator();
    const cipher = createCipher(Buffer.alloc(32, 7), new FakeRandom());
    const ana = createUsersRepo(db, clock, ids).create({ email: "ana@b.mx", name: "Ana", role: "user" }).id;
    const weeks = createStudioWeeksRepo(db, clock, ids, cipher);
    const drafts = createStudioDraftsRepo(db, clock, ids, cipher);
    createStudioVoicesRepo(db, clock, cipher).save(ana, {
      whoIAm: "x",
      audience: "",
      tone: "",
      wordsIUse: [],
      wordsIAvoid: [],
      topics: [],
    });
    createStudioStoriesRepo(db, clock, ids, cipher).create(ana, {
      topic: "role",
      question: "q",
      answer: "a",
    });
    const plan = { days: Array.from({ length: 7 }, () => ({ mode: "engage" as const })), accounts: [] };
    const content = { idea: "", hooks: [], chosenHook: null, text: "t", unsupported: [] };
    const draft = (weekStart: string, approved: boolean) => {
      const d = drafts.create(ana, {
        weekStart,
        dayIndex: null,
        status: "quality",
        language: "es",
        formulaId: null,
        content,
      });
      if (approved) drafts.update(ana, d.id, { status: "approved", approvedAt: clock.now().toISOString() });
      return d.id;
    };
    // Semana del 3 al 9 de agosto: termina el 9, se borra a partir del 8 de noviembre (9 + 90 días).
    weeks.save(ana, "2026-08-03", plan);
    const oldDraft = draft("2026-08-03", false);
    const oldApproved = draft("2026-08-03", true);
    // Una semana después: todavía dentro de los 90 días.
    weeks.save(ana, "2026-08-10", plan);
    const recentDraft = draft("2026-08-10", false);

    clock.advance(97 * DAY + 6 * 3_600_000);
    const result = purgeExpired(db, clock.now());
    assert.equal(result.studioWeeks, 1);
    assert.equal(result.studioDrafts, 1);
    assert.equal(drafts.get(ana, oldDraft), undefined);
    assert.ok(drafts.get(ana, oldApproved), "los aprobados se conservan");
    assert.ok(drafts.get(ana, recentDraft));
    assert.equal(weeks.get(ana, "2026-08-03"), undefined);
    assert.ok(weeks.get(ana, "2026-08-10"));
    assert.equal(count(db, "studio_voices"), 1);
    assert.equal(count(db, "studio_stories"), 1);
  });

  it("borra interacciones, comentarios recibidos y quién interactuó a los 30 días; las métricas se quedan (003, FR-028)", () => {
    const db = freshDb();
    const clock = new FakeClock("2026-12-01T12:00:00.000Z");
    const ids = new SequentialIdGenerator();
    const cipher = createCipher(Buffer.alloc(32, 7), new FakeRandom());
    const ana = createUsersRepo(db, clock, ids).create({ email: "ana@b.mx", name: "Ana", role: "user" }).id;
    const draft = createStudioDraftsRepo(db, clock, ids, cipher).create(ana, {
      weekStart: "2026-11-30",
      dayIndex: 1,
      status: "published",
      language: "es",
      formulaId: "F4",
      content: { idea: "", hooks: [], chosenHook: null, text: "Post", unsupported: [] },
    });
    const interactions = createStudioInteractionsRepo(db, clock, ids, cipher);
    const received = createStudioReceivedRepo(db, clock, ids, cipher);
    const engagers = createStudioEngagersRepo(db, clock, ids, cipher);
    const metrics = createStudioMetricsRepo(db, clock, ids);
    const addAll = (n: number) => {
      interactions.create(ana, {
        weekStart: "2026-11-30",
        kind: "comment",
        targetUrn: `urn:li:activity:${n}`,
        parentCommentUrn: null,
        accountIndex: null,
        content: { sourceText: "x", options: [], text: "y" },
      });
      received.upsertMany(ana, draft.id, [
        {
          commentUrn: `urn:li:comment:(urn:li:activity:1,${n})`,
          authorName: "Marta",
          authorHeadline: "",
          authorUrl: null,
          text: "Hola",
          commentedAt: clock.now().toISOString(),
          replied: false,
        },
      ]);
      engagers.replace(ana, draft.id, [
        {
          name: `Persona ${n}`,
          headline: "",
          company: null,
          profileUrl: null,
          kind: "liker",
          class: "unknown",
          classReason: "",
          classSource: "rules",
        },
      ]);
      metrics.add(ana, draft.id, {
        source: "publora",
        impressions: n,
        membersReached: null,
        reactions: 0,
        comments: 0,
        reshares: 0,
      });
    };
    addAll(1);
    clock.advance(31 * DAY);
    const result = purgeExpired(db, clock.now());
    assert.equal(result.studioInteractions, 1);
    assert.equal(result.studioReceived, 1);
    assert.equal(result.studioEngagers, 1);
    assert.equal(count(db, "studio_metrics"), 1, "las métricas propias se quedan");
    addAll(2);
    clock.advance(29 * DAY);
    purgeExpired(db, clock.now());
    assert.equal(count(db, "studio_interactions"), 1, "lo de hace 29 días se queda");
    assert.equal(count(db, "studio_received_comments"), 1);
    assert.equal(count(db, "studio_engagers"), 1);
  });
});

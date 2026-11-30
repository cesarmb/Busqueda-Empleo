// 003, data-model.md: repositorios de programar, comunidad, métricas y quién interactuó. Solo su dueño los ve y el
// contenido marcado 🔒 no queda en claro en la base.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import type { Database } from "../../src/storage/db.js";
import { createStudioDraftsRepo } from "../../src/storage/repositories/studio-drafts.js";
import { createStudioEngagersRepo } from "../../src/storage/repositories/studio-engagers.js";
import { createStudioInteractionsRepo } from "../../src/storage/repositories/studio-interactions.js";
import { createStudioMetricsRepo } from "../../src/storage/repositories/studio-metrics.js";
import { createStudioReceivedRepo } from "../../src/storage/repositories/studio-received.js";
import { createStudioSchedulesRepo } from "../../src/storage/repositories/studio-schedules.js";
import { createStudioSettingsRepo } from "../../src/storage/repositories/studio-settings.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

const SECRET = "TEXTO-PRIVADO-DE-ANA";
const THIRD = "Marta Ajena";

function setup() {
  const db = freshDb();
  const clock = new FakeClock();
  const ids = new SequentialIdGenerator();
  const cipher = createCipher(Buffer.alloc(32, 5), new FakeRandom());
  const users = createUsersRepo(db, clock, ids);
  const ana = users.create({ email: "ana@b.mx", name: "Ana", role: "user" }).id;
  const beto = users.create({ email: "beto@b.mx", name: "Beto", role: "user" }).id;
  const drafts = createStudioDraftsRepo(db, clock, ids, cipher);
  const draft = drafts.create(ana, {
    weekStart: "2026-11-30",
    dayIndex: 1,
    status: "approved",
    language: "es",
    formulaId: "F4",
    content: { idea: "", hooks: [], chosenHook: null, text: "Mi post", unsupported: [] },
  });
  return {
    db,
    clock,
    ana,
    beto,
    draftId: draft.id,
    settings: createStudioSettingsRepo(db, clock, cipher),
    schedules: createStudioSchedulesRepo(db, clock, ids),
    interactions: createStudioInteractionsRepo(db, clock, ids, cipher),
    received: createStudioReceivedRepo(db, clock, ids, cipher),
    metrics: createStudioMetricsRepo(db, clock, ids),
    engagers: createStudioEngagersRepo(db, clock, ids, cipher),
  };
}

/** true si el texto aparece en claro en alguna columna de la tabla. */
function inClear(db: Database, table: string, text: string): boolean {
  return db
    .prepare(`SELECT * FROM ${table}`)
    .all()
    .some((row) =>
      Object.values(row).some((v) =>
        v instanceof Uint8Array ? Buffer.from(v).toString("latin1").includes(text) : String(v).includes(text),
      ),
    );
}

describe("repositorios de la segunda entrega", () => {
  it("preferencias: meta 15 por omisión, cuenta de Publora cifrada", () => {
    const { db, settings, ana, beto } = setup();
    assert.deepEqual(settings.get(ana), {
      publoraPlatformId: null,
      publoraAccountName: null,
      weeklyGoal: 15,
    });
    settings.setAccount(ana, "linkedin-Ab12", THIRD);
    settings.setGoal(ana, 20);
    assert.deepEqual(settings.get(ana), {
      publoraPlatformId: "linkedin-Ab12",
      publoraAccountName: THIRD,
      weeklyGoal: 20,
    });
    assert.equal(settings.get(beto).publoraPlatformId, null);
    assert.ok(!inClear(db, "studio_settings", THIRD));
  });

  it("programaciones: la vigente por borrador, cambios de estado y las que toca revisar", () => {
    const { schedules, ana, beto, draftId, clock } = setup();
    const s = schedules.create(ana, {
      draftId,
      postGroupId: "pg_1",
      scheduledAt: "2026-12-01T14:15:00.000Z",
      idempotencyKey: "k1",
    });
    assert.equal(s.status, "scheduled");
    assert.equal(schedules.current(ana, draftId)?.id, s.id);
    assert.equal(schedules.current(beto, draftId), undefined);
    assert.deepEqual(schedules.due("2026-12-01T14:00:00.000Z"), [], "todavía no es la hora");
    assert.deepEqual(
      schedules.due("2026-12-01T14:30:00.000Z").map((d) => d.id),
      [s.id],
    );
    clock.advance(60_000);
    schedules.update(ana, s.id, {
      status: "published",
      postedUrn: "urn:li:share:1",
      permalink: "https://www.linkedin.com/feed/update/urn:li:share:1/",
      publishedAt: "2026-12-01T14:15:04.000Z",
    });
    const published = schedules.get(ana, s.id);
    assert.equal(published?.status, "published");
    assert.equal(published?.postedUrn, "urn:li:share:1");
    assert.deepEqual(schedules.due("2026-12-01T15:00:00.000Z"), [], "una publicada ya no se revisa");
    schedules.update(ana, s.id, { status: "cancelled" });
    assert.equal(schedules.current(ana, draftId), undefined, "una cancelada no es vigente");
  });

  it("interacciones: contenido cifrado y conteo de la semana", () => {
    const { db, interactions, ana, beto } = setup();
    const i = interactions.create(ana, {
      weekStart: "2026-11-30",
      kind: "comment",
      targetUrn: "urn:li:activity:1",
      parentCommentUrn: null,
      accountIndex: 2,
      content: { sourceText: `Post de ${THIRD}`, options: [SECRET], text: SECRET },
    });
    assert.equal(interactions.get(beto, i.id), undefined);
    assert.equal(interactions.countDone(ana, "2026-11-30"), 0);
    interactions.update(ana, i.id, {
      status: "published",
      publishedUrn: "urn:li:comment:(x,1)",
      scoreTotal: 80,
    });
    interactions.create(ana, {
      weekStart: "2026-11-30",
      kind: "reply",
      targetUrn: "urn:li:activity:2",
      parentCommentUrn: "urn:li:comment:(urn:li:activity:2,3)",
      accountIndex: null,
      content: { sourceText: "", options: [], text: "Gracias" },
    });
    assert.equal(interactions.countDone(ana, "2026-11-30"), 1, "solo cuenta lo publicado o hecho");
    assert.equal(interactions.listForWeek(ana, "2026-11-30").length, 2);
    assert.equal(interactions.get(ana, i.id)?.content.text, SECRET);
    assert.ok(!inClear(db, "studio_interactions", SECRET));
    assert.ok(!inClear(db, "studio_interactions", THIRD));
  });

  it("comentarios recibidos: se guardan una vez, cifrados, y se marcan respondidos", () => {
    const { db, received, ana, beto, draftId } = setup();
    const item = {
      commentUrn: "urn:li:comment:(urn:li:activity:1,7)",
      authorName: THIRD,
      authorHeadline: "Recruiter",
      authorUrl: "https://www.linkedin.com/in/marta",
      text: "Buen post",
      commentedAt: "2026-12-01T16:00:00.000Z",
      replied: false,
    };
    received.upsertMany(ana, draftId, [item]);
    received.upsertMany(ana, draftId, [{ ...item, text: "Buen post (editado)" }]);
    const list = received.list(ana, draftId);
    assert.equal(list.length, 1);
    assert.equal(list[0]?.text, "Buen post (editado)");
    assert.deepEqual(received.list(beto, draftId), []);
    received.markReplied(ana, list[0]?.id ?? "");
    assert.equal(received.get(ana, list[0]?.id ?? "")?.replied, true);
    assert.ok(!inClear(db, "studio_received_comments", THIRD));
  });

  it("métricas: varias lecturas por post, la más reciente primero", () => {
    const { metrics, ana, beto, draftId, clock } = setup();
    metrics.add(ana, draftId, {
      source: "publora",
      impressions: 100,
      membersReached: 80,
      reactions: 5,
      comments: 1,
      reshares: 0,
    });
    clock.advance(86_400_000);
    metrics.add(ana, draftId, {
      source: "apify",
      impressions: null,
      membersReached: null,
      reactions: 9,
      comments: 2,
      reshares: 1,
    });
    const list = metrics.list(ana, draftId);
    assert.deepEqual(
      list.map((m) => [m.source, m.reactions]),
      [
        ["apify", 9],
        ["publora", 5],
      ],
    );
    assert.deepEqual(metrics.list(beto, draftId), []);
  });

  it("quién interactuó: se reemplaza por post, cifrado, y se corrige la clase", () => {
    const { db, engagers, ana, beto, draftId } = setup();
    engagers.replace(ana, draftId, [
      {
        name: THIRD,
        headline: "Technical Recruiter",
        company: null,
        profileUrl: "https://www.linkedin.com/in/marta",
        kind: "both",
        class: "recruiter",
        classReason: "titular contiene 'recruiter'",
        classSource: "rules",
      },
    ]);
    const [first] = engagers.list(ana, draftId);
    assert.equal(first?.name, THIRD);
    assert.deepEqual(engagers.list(beto, draftId), []);
    engagers.setClass(ana, first?.id ?? "", "buyer", "corregido a mano", "user");
    assert.deepEqual(
      [engagers.get(ana, first?.id ?? "")?.class, engagers.get(ana, first?.id ?? "")?.classSource],
      ["buyer", "user"],
    );
    assert.ok(!inClear(db, "studio_engagers", THIRD));
  });
});

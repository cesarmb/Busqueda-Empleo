// 002, FR-027: voz, historias, planes y borradores van cifrados, solo los lee su dueño y se borran con la cuenta.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import type { WeekPlan } from "../../src/domain/studio/types.js";
import { createStudioDraftsRepo } from "../../src/storage/repositories/studio-drafts.js";
import { createStudioStoriesRepo } from "../../src/storage/repositories/studio-stories.js";
import { createStudioVoicesRepo } from "../../src/storage/repositories/studio-voices.js";
import { createStudioWeeksRepo } from "../../src/storage/repositories/studio-weeks.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

const SECRET = "Lideré la migración de 40 microservicios en Acme";

function setup() {
  const db = freshDb();
  const clock = new FakeClock();
  const ids = new SequentialIdGenerator();
  const cipher = createCipher(Buffer.alloc(32, 5), new FakeRandom());
  const users = createUsersRepo(db, clock, ids);
  const ana = users.create({ email: "ana@b.mx", name: "Ana", role: "user" }).id;
  const beto = users.create({ email: "beto@b.mx", name: "Beto", role: "user" }).id;
  return {
    db,
    users,
    ana,
    beto,
    voices: createStudioVoicesRepo(db, clock, cipher),
    stories: createStudioStoriesRepo(db, clock, ids, cipher),
    weeks: createStudioWeeksRepo(db, clock, ids, cipher),
    drafts: createStudioDraftsRepo(db, clock, ids, cipher),
  };
}

const PLAN: WeekPlan = {
  days: [
    { mode: "post", pillar: "Prueba", formulaId: "F4", time: "08:15", language: "es", topic: SECRET },
    { mode: "engage" },
    { mode: "engage" },
    { mode: "engage" },
    { mode: "engage" },
    { mode: "engage" },
    { mode: "engage" },
  ],
  accounts: [{ group: "reach", name: "Reclutadora", url: null }],
};

/** Ninguna columna de ninguna tabla del estudio guarda el texto en claro. */
function plainTextFound(db: ReturnType<typeof setup>["db"]): string[] {
  const found: string[] = [];
  for (const table of ["studio_voices", "studio_stories", "studio_weeks", "studio_drafts"]) {
    for (const row of db.prepare(`SELECT * FROM ${table}`).all()) {
      for (const [column, value] of Object.entries(row)) {
        const text = value instanceof Uint8Array ? Buffer.from(value).toString("utf8") : String(value);
        if (text.includes("microservicios")) found.push(`${table}.${column}`);
      }
    }
  }
  return found;
}

describe("repositorios del estudio", () => {
  it("guardan cifrado y devuelven el contenido a su dueño", () => {
    const w = setup();
    w.voices.save(w.ana, {
      whoIAm: SECRET,
      audience: "Reclutadores",
      tone: "Directo",
      wordsIUse: ["Java"],
      wordsIAvoid: [],
      topics: [],
    });
    const story = w.stories.create(w.ana, { topic: "number", question: "¿Qué lograste?", answer: SECRET });
    w.weeks.save(w.ana, "2026-11-30", PLAN);
    const draft = w.drafts.create(w.ana, {
      weekStart: "2026-11-30",
      dayIndex: 0,
      status: "plan",
      language: "es",
      formulaId: "F4",
      content: { idea: SECRET, hooks: [], chosenHook: null, text: SECRET, unsupported: [] },
    });

    assert.deepEqual(plainTextFound(w.db), [], "ningún texto en claro en la base");
    assert.equal(w.voices.get(w.ana)?.whoIAm, SECRET);
    assert.equal(w.stories.get(w.ana, story.id)?.answer, SECRET);
    assert.deepEqual(w.weeks.get(w.ana, "2026-11-30"), PLAN);
    assert.equal(w.drafts.get(w.ana, draft.id)?.content.text, SECRET);
    assert.deepEqual(
      w.drafts.listForWeek(w.ana, "2026-11-30").map((d) => d.id),
      [draft.id],
    );
  });

  it("nadie más los lee ni los cambia", () => {
    const w = setup();
    const story = w.stories.create(w.ana, { topic: "lesson", question: "¿Qué aprendiste?", answer: "Algo" });
    const draft = w.drafts.create(w.ana, {
      weekStart: "2026-11-30",
      dayIndex: null,
      status: "quality",
      language: "en",
      formulaId: null,
      content: { idea: "", hooks: [], chosenHook: null, text: "Hola", unsupported: [] },
    });
    assert.equal(w.stories.get(w.beto, story.id), undefined);
    assert.deepEqual(w.stories.list(w.beto), []);
    assert.equal(w.drafts.get(w.beto, draft.id), undefined);
    assert.equal(w.drafts.update(w.beto, draft.id, { status: "approved" }), false);
    assert.equal(w.drafts.remove(w.beto, draft.id), false);
    assert.equal(w.stories.remove(w.beto, story.id), false);
    assert.equal(w.drafts.get(w.ana, draft.id)?.status, "quality");
  });

  it("la eliminación definitiva de la cuenta los borra (FR-027)", () => {
    const w = setup();
    w.voices.save(w.ana, { whoIAm: "x", audience: "", tone: "", wordsIUse: [], wordsIAvoid: [], topics: [] });
    w.stories.create(w.ana, { topic: "role", question: "q", answer: "a" });
    w.weeks.save(w.ana, "2026-11-30", PLAN);
    w.drafts.create(w.ana, {
      weekStart: "2026-11-30",
      dayIndex: 0,
      status: "plan",
      language: "es",
      formulaId: "F4",
      content: { idea: "", hooks: [], chosenHook: null, text: "", unsupported: [] },
    });
    w.users.wipe(w.ana, "erased:x");
    for (const table of ["studio_voices", "studio_stories", "studio_weeks", "studio_drafts"]) {
      assert.equal(Number(w.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n), 0, table);
    }
  });
});

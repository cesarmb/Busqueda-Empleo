// 003, data-model.md: la migración 006 suma Publora a Conectar, el permiso "Publicar en LinkedIn" y las tablas de
// programar, comunidad, métricas y quién interactuó.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Database, migrate, openDatabase } from "../../src/storage/db.js";

const NOW = "2026-11-29T00:00:00.000Z";

function preDb(): Database {
  const db = openDatabase(":memory:");
  migrate(db, { until: 5 });
  const user = db.prepare(
    "INSERT INTO users (id, email, name, role, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  user.run("a1", "admin@b.mx", "Admin", "admin", "active", NOW, NOW);
  user.run("a2", "baja@b.mx", "Baja", "admin", "deactivated", NOW, NOW);
  user.run("u1", "ana@b.mx", "Ana", "user", "active", NOW, NOW);
  const section = db.prepare("INSERT INTO user_sections (user_id, section) VALUES (?, ?)");
  for (const s of ["home", "linkedin", "admin_users"]) section.run("a1", s);
  section.run("a2", "home");
  for (const s of ["home", "linkedin"]) section.run("u1", s);
  db.prepare(
    `INSERT INTO connections (id, user_id, tool, status, secret, secret_hint, preferred_for_ranking, connected_at, last_checked_at)
     VALUES ('c1', 'u1', 'ai_gemini', 'connected', x'00', '1234', 1, ?, ?)`,
  ).run(NOW, NOW);
  return db;
}

const sectionsOf = (db: Database, id: string) =>
  db
    .prepare("SELECT section FROM user_sections WHERE user_id = ? ORDER BY section")
    .all(id)
    .map((r) => String(r.section));

const insertDraft = (db: Database) =>
  db
    .prepare(
      `INSERT INTO studio_drafts (id, user_id, week_start, day_index, status, language, formula_id, content, created_at, updated_at)
       VALUES ('d1', 'u1', '2026-11-30', 1, 'approved', 'es', 'F4', x'00', ?, ?)`,
    )
    .run(NOW, NOW);

describe("migración 006: publicar, comunidad y métricas", () => {
  it("Conectar acepta Publora y conserva las conexiones, con su preferido", () => {
    const db = preDb();
    migrate(db);
    const row = db.prepare("SELECT tool, preferred_for_ranking FROM connections WHERE id = 'c1'").get();
    assert.deepEqual([row?.tool, row?.preferred_for_ranking], ["ai_gemini", 1]);
    db.prepare(
      `INSERT INTO connections (id, user_id, tool, status, secret, secret_hint, connected_at, last_checked_at)
       VALUES ('c2', 'u1', 'publora', 'connected', x'00', 'abcd', ?, ?)`,
    ).run(NOW, NOW);
    assert.throws(() =>
      db
        .prepare(
          `INSERT INTO connections (id, user_id, tool, status, secret, connected_at, last_checked_at)
           VALUES ('c3', 'u1', 'otra', 'connected', x'00', ?, ?)`,
        )
        .run(NOW, NOW),
    );
    assert.throws(
      () =>
        db
          .prepare(
            `INSERT INTO connections (id, user_id, tool, status, secret, preferred_for_ranking, connected_at, last_checked_at)
             VALUES ('c4', 'u1', 'ai_openai', 'connected', x'00', 1, ?, ?)`,
          )
          .run(NOW, NOW),
      "sigue habiendo un solo proveedor preferido por persona",
    );
  });

  it("acepta 'linkedin_publish' y se la da solo a los administradores activos (FR-001a)", () => {
    const db = preDb();
    migrate(db);
    assert.deepEqual(sectionsOf(db, "a1"), ["admin_users", "home", "linkedin", "linkedin_publish"]);
    assert.deepEqual(sectionsOf(db, "a2"), ["home"]);
    assert.deepEqual(sectionsOf(db, "u1"), ["home", "linkedin"], "un usuario existente no la recibe");
    db.prepare("INSERT INTO user_sections (user_id, section) VALUES ('u1', 'linkedin_publish')").run();
  });

  it("la auditoría acepta las acciones de publicar y conserva las anteriores", () => {
    const db = preDb();
    db.prepare(
      "INSERT INTO audit_log (id, occurred_at, actor_user_id, action, target, details) VALUES ('a1', ?, 'a1', 'user_created', 'u1', '{}')",
    ).run(NOW);
    migrate(db);
    assert.equal(db.prepare("SELECT action FROM audit_log WHERE id = 'a1'").get()?.action, "user_created");
    const add = db.prepare(
      "INSERT INTO audit_log (id, occurred_at, actor_user_id, action, target, details) VALUES (?, ?, 'a1', ?, 'd1', '{}')",
    );
    for (const action of [
      "studio_post_scheduled",
      "studio_post_rescheduled",
      "studio_post_unscheduled",
      "studio_comment_published",
    ])
      add.run(action, NOW, action);
    assert.throws(() => add.run("x", NOW, "otra_accion"));
  });

  it("crea las seis tablas nuevas con sus reglas", () => {
    const db = preDb();
    migrate(db);
    insertDraft(db);
    db.prepare("INSERT INTO studio_settings (user_id, updated_at) VALUES ('u1', ?)").run(NOW);
    assert.equal(db.prepare("SELECT weekly_goal FROM studio_settings").get()?.weekly_goal, 15);
    assert.throws(() => db.prepare("UPDATE studio_settings SET weekly_goal = 101").run());
    assert.throws(() => db.prepare("UPDATE studio_settings SET weekly_goal = 0").run());

    const schedule = db.prepare(
      `INSERT INTO studio_schedules (id, user_id, draft_id, post_group_id, scheduled_at, status, idempotency_key, created_at, updated_at)
       VALUES (?, 'u1', 'd1', 'pg', ?, ?, 'k', ?, ?)`,
    );
    for (const status of ["scheduled", "unconfirmed", "published", "failed", "cancelled"])
      schedule.run(`s-${status}`, NOW, status, NOW, NOW);
    assert.throws(() => schedule.run("s-x", NOW, "draft", NOW, NOW));

    const interaction = db.prepare(
      `INSERT INTO studio_interactions (id, user_id, week_start, kind, target_urn, content, status, created_at, updated_at)
       VALUES (?, 'u1', '2026-11-30', ?, 'urn:li:activity:1', x'00', ?, ?, ?)`,
    );
    interaction.run("i1", "comment", "draft", NOW, NOW);
    interaction.run("i2", "reply", "done_manual", NOW, NOW);
    assert.throws(() => interaction.run("i3", "like", "draft", NOW, NOW));
    assert.throws(() => interaction.run("i4", "comment", "sent", NOW, NOW));

    db.prepare(
      `INSERT INTO studio_received_comments (id, user_id, draft_id, comment_urn, content, commented_at, replied, fetched_at)
       VALUES ('r1', 'u1', 'd1', 'urn:li:comment:(urn:li:activity:1,2)', x'00', ?, 0, ?)`,
    ).run(NOW, NOW);
    db.prepare(
      `INSERT INTO studio_metrics (id, user_id, draft_id, read_at, source, impressions) VALUES ('m1', 'u1', 'd1', ?, 'publora', 10)`,
    ).run(NOW);
    assert.throws(() =>
      db
        .prepare(
          `INSERT INTO studio_metrics (id, user_id, draft_id, read_at, source) VALUES ('m2', 'u1', 'd1', ?, 'otro')`,
        )
        .run(NOW),
    );
    const engager = db.prepare(
      `INSERT INTO studio_engagers (id, user_id, draft_id, content, kind, class, class_reason, class_source, fetched_at)
       VALUES (?, 'u1', 'd1', x'00', 'liker', ?, 'motivo', 'rules', ?)`,
    );
    for (const c of ["peer", "recruiter", "buyer", "other", "unknown"]) engager.run(`e-${c}`, c, NOW);
    assert.throws(() => engager.run("e-x", "friend", NOW));

    // Borrar el borrador se lleva su programación, sus comentarios, sus métricas y quién interactuó.
    db.prepare("DELETE FROM studio_drafts WHERE id = 'd1'").run();
    for (const table of ["studio_schedules", "studio_received_comments", "studio_metrics", "studio_engagers"])
      assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n, 0, table);
  });
});

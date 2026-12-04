import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { migrate, openDatabase } from "../../src/storage/db.js";

const TABLES = [
  "users",
  "user_sections",
  "sessions",
  "oauth_states",
  "portals",
  "user_portal_selection",
  "connections",
  "cvs",
  "cv_consents",
  "search_jobs",
  "vacancies",
  "exports",
  "portal_health_events",
  "audit_log",
];

function tableNames(db: ReturnType<typeof openDatabase>): string[] {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((r) => String(r.name));
}

describe("migraciones", () => {
  it("crea todas las tablas del modelo de datos", () => {
    const db = openDatabase(":memory:");
    migrate(db);
    const names = tableNames(db);
    for (const t of TABLES) assert.ok(names.includes(t), `falta la tabla ${t}`);
  });

  it("es idempotente", () => {
    const db = openDatabase(":memory:");
    migrate(db);
    migrate(db);
    const count = db.prepare("SELECT COUNT(*) AS n FROM portals").get();
    assert.equal(Number(count?.n), 7);
  });

  it("siembra los siete portales activos; occ, indeed, linkedin y google_jobs requieren apify", () => {
    const db = openDatabase(":memory:");
    migrate(db);
    const rows = db.prepare("SELECT id, active, requires_connection FROM portals ORDER BY id").all();
    assert.deepEqual(
      rows.map((r) => [r.id, Number(r.active), r.requires_connection]),
      [
        ["computrabajo", 1, null],
        ["google_jobs", 1, "apify"],
        ["hireline", 1, null],
        ["indeed", 1, "apify"],
        ["linkedin", 1, "apify"],
        ["michael_page", 1, null],
        ["occ", 1, "apify"],
      ],
    );
  });

  it("aplica claves foráneas", () => {
    const db = openDatabase(":memory:");
    migrate(db);
    assert.throws(() =>
      db.prepare("INSERT INTO user_sections (user_id, section) VALUES ('no-existe', 'home')").run(),
    );
  });

  it("restringe los valores de rol y estado", () => {
    const db = openDatabase(":memory:");
    migrate(db);
    const insert = db.prepare(
      "INSERT INTO users (id, email, name, role, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    assert.throws(() => insert.run("u1", "a@b.mx", "A", "root", "active", "t", "t"));
    assert.throws(() => insert.run("u2", "b@b.mx", "B", "user", "borrado", "t", "t"));
    insert.run("u3", "c@b.mx", "C", "user", "active", "t", "t");
    assert.throws(() => insert.run("u4", "c@b.mx", "C2", "user", "active", "t", "t"), /UNIQUE/);
  });

  it("como máximo una conexión de IA preferida por usuario", () => {
    const db = openDatabase(":memory:");
    migrate(db);
    db.prepare(
      "INSERT INTO users (id, email, name, role, status, created_at, updated_at) VALUES ('u', 'u@b.mx', 'U', 'user', 'active', 't', 't')",
    ).run();
    const insert = db.prepare(
      "INSERT INTO connections (id, user_id, tool, status, secret, preferred_for_ranking, connected_at, last_checked_at) VALUES (?, 'u', ?, 'connected', X'00', ?, 't', 't')",
    );
    insert.run("c1", "ai_anthropic", 1);
    assert.throws(() => insert.run("c2", "ai_openai", 1), /UNIQUE/);
    insert.run("c3", "ai_gemini", 0);
  });
});

describe("migración 005: estudio de LinkedIn", () => {
  function preStudioDb() {
    const db = openDatabase(":memory:");
    migrate(db, { until: 4 });
    const now = "2026-11-28T00:00:00.000Z";
    const user = db.prepare(
      "INSERT INTO users (id, email, name, role, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    user.run("a1", "admin@b.mx", "Admin", "admin", "active", now, now);
    user.run("a2", "baja@b.mx", "Baja", "admin", "deactivated", now, now);
    user.run("u1", "ana@b.mx", "Ana", "user", "active", now, now);
    const section = db.prepare("INSERT INTO user_sections (user_id, section) VALUES (?, ?)");
    for (const s of ["home", "search", "admin_users"]) section.run("a1", s);
    section.run("a2", "home");
    for (const s of ["home", "connect"]) section.run("u1", s);
    db.prepare(
      "INSERT INTO cv_consents (id, user_id, provider, granted_at, revoked_at, text_version) VALUES ('c1', 'u1', 'gemini', ?, NULL, 'v1')",
    ).run(now);
    return db;
  }
  const sectionsOf = (db: ReturnType<typeof openDatabase>, id: string) =>
    db
      .prepare("SELECT section FROM user_sections WHERE user_id = ? ORDER BY section")
      .all(id)
      .map((r) => String(r.section));

  it("conserva los permisos, acepta 'linkedin' y se la da solo a los administradores activos (FR-001a)", () => {
    const db = preStudioDb();
    migrate(db, { until: 5 });
    assert.deepEqual(sectionsOf(db, "a1"), ["admin_users", "home", "linkedin", "search"]);
    assert.deepEqual(sectionsOf(db, "a2"), ["home"], "un administrador dado de baja no la recibe");
    assert.deepEqual(sectionsOf(db, "u1"), ["connect", "home"], "un usuario existente no la recibe");
    db.prepare("INSERT INTO user_sections (user_id, section) VALUES ('u1', 'linkedin')").run();
    assert.throws(() =>
      db.prepare("INSERT INTO user_sections (user_id, section) VALUES ('u1', 'otra')").run(),
    );
  });

  it("los consentimientos existentes quedan con propósito 'ranking' y se acepta 'studio'", () => {
    const db = preStudioDb();
    migrate(db, { until: 5 });
    assert.equal(db.prepare("SELECT purpose FROM cv_consents WHERE id = 'c1'").get()?.purpose, "ranking");
    assert.throws(() =>
      db
        .prepare(
          "INSERT INTO cv_consents (id, user_id, provider, granted_at, text_version, purpose) VALUES ('c2', 'u1', 'gemini', 'x', 'v', 'otro')",
        )
        .run(),
    );
  });

  it("crea las tablas del estudio", () => {
    const db = preStudioDb();
    migrate(db, { until: 5 });
    const names = tableNames(db);
    for (const t of ["studio_voices", "studio_stories", "studio_weeks", "studio_drafts"])
      assert.ok(names.includes(t), `falta la tabla ${t}`);
  });
});

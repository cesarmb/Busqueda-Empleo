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
    assert.equal(Number(count?.n), 6);
  });

  it("siembra los seis portales activos; occ, indeed y linkedin requieren apify", () => {
    const db = openDatabase(":memory:");
    migrate(db);
    const rows = db.prepare("SELECT id, active, requires_connection FROM portals ORDER BY id").all();
    assert.deepEqual(
      rows.map((r) => [r.id, Number(r.active), r.requires_connection]),
      [
        ["computrabajo", 1, null],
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

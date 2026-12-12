// 006, data-model.md: la migración 009 solo agrega las dos tablas del perfil; no toca nada de lo anterior.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Database, migrate, openDatabase } from "../../src/storage/db.js";

const NOW = "2026-12-11T00:00:00.000Z";

function preDb(): Database {
  const db = openDatabase(":memory:");
  migrate(db, { until: 8 });
  const user = db.prepare(
    "INSERT INTO users (id, email, name, role, status, created_at, updated_at) VALUES (?, ?, ?, 'user', 'active', ?, ?)",
  );
  user.run("u1", "ana@b.mx", "Ana", NOW, NOW);
  user.run("u2", "beto@b.mx", "Beto", NOW, NOW);
  const voice = db.prepare("INSERT INTO studio_voices (user_id, content, updated_at) VALUES (?, ?, ?)");
  voice.run("u1", new Uint8Array([1, 2, 3]), NOW);
  voice.run("u2", new Uint8Array([4, 5, 6]), NOW);
  return db;
}

const columns = (db: Database, table: string) =>
  db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((c) => `${c.name}:${c.type}:${c.notnull}:${c.pk}`);

const insertReview = (db: Database, userId: string, total: number) =>
  db
    .prepare(
      "INSERT INTO studio_profile_reviews (user_id, profile_hash, total, provider, scored_at, criteria_enc) VALUES (?, 'h', ?, 'gemini', ?, 'c')",
    )
    .run(userId, total, NOW);

describe("migración 009: perfil del estudio", () => {
  it("conserva lo anterior", () => {
    const db = preDb();
    migrate(db);
    assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM studio_voices").get()?.n), 2);
    assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM users").get()?.n), 2);
  });

  it("crea studio_profiles y studio_profile_reviews con sus columnas", () => {
    const db = preDb();
    migrate(db);
    assert.deepEqual(columns(db, "studio_profiles"), [
      "user_id:TEXT:0:1",
      "data_enc:TEXT:1:0",
      "updated_at:TEXT:1:0",
    ]);
    assert.deepEqual(columns(db, "studio_profile_reviews"), [
      "user_id:TEXT:0:1",
      "profile_hash:TEXT:1:0",
      "total:INTEGER:1:0",
      "previous_total:INTEGER:0:0",
      "provider:TEXT:1:0",
      "scored_at:TEXT:1:0",
      "criteria_enc:TEXT:1:0",
      "proposals_enc:TEXT:0:0",
      "proposed_at:TEXT:0:0",
    ]);
  });

  it("el total va de 0 a 100", () => {
    const db = preDb();
    migrate(db);
    assert.throws(() => insertReview(db, "u1", 101));
    assert.throws(() => insertReview(db, "u1", -1));
    insertReview(db, "u1", 100);
  });

  it("borrar a la persona borra sus filas de ambas tablas", () => {
    const db = preDb();
    migrate(db);
    db.prepare("INSERT INTO studio_profiles (user_id, data_enc, updated_at) VALUES ('u1', 'x', ?)").run(NOW);
    db.prepare("INSERT INTO studio_profiles (user_id, data_enc, updated_at) VALUES ('u2', 'y', ?)").run(NOW);
    insertReview(db, "u1", 50);
    db.prepare("DELETE FROM studio_voices WHERE user_id = 'u1'").run();
    db.prepare("DELETE FROM users WHERE id = 'u1'").run();
    assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM studio_profiles").get()?.n), 1);
    assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM studio_profile_reviews").get()?.n), 0);
  });

  it("las claves foráneas siguen encendidas y sin referencias rotas", () => {
    const db = preDb();
    migrate(db);
    assert.equal(Number(db.prepare("PRAGMA foreign_keys").get()?.foreign_keys), 1);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  });
});

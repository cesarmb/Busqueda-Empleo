// 004, data-model.md: la migración 007 suma OpenRouter a Conectar, a los consentimientos y a las búsquedas, y agrega
// el modelo de la conexión. Reconstruye search_jobs, que tiene hijas con ON DELETE CASCADE: no debe borrar nada.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Database, migrate, openDatabase } from "../../src/storage/db.js";

const NOW = "2026-11-30T00:00:00.000Z";

function preDb(): Database {
  const db = openDatabase(":memory:");
  migrate(db, { until: 6 });
  db.prepare(
    "INSERT INTO users (id, email, name, role, status, created_at, updated_at) VALUES ('u1', 'ana@b.mx', 'Ana', 'user', 'active', ?, ?)",
  ).run(NOW, NOW);
  const conn = db.prepare(
    `INSERT INTO connections (id, user_id, tool, status, secret, secret_hint, preferred_for_ranking, connected_at, last_checked_at)
     VALUES (?, 'u1', ?, 'connected', x'00', '1234', ?, ?, ?)`,
  );
  conn.run("c1", "ai_gemini", 1, NOW, NOW);
  conn.run("c2", "ai_openai", 0, NOW, NOW);
  conn.run("c3", "publora", 0, NOW, NOW);
  const consent = db.prepare(
    "INSERT INTO cv_consents (id, user_id, provider, granted_at, revoked_at, text_version, purpose) VALUES (?, 'u1', ?, ?, NULL, 'v1', ?)",
  );
  consent.run("k1", "gemini", NOW, "ranking");
  consent.run("k2", "anthropic", NOW, "studio");
  db.prepare(
    `INSERT INTO search_jobs (id, user_id, filters, portals, status, progress, with_ranking, ranking_provider, ranking_status, ranking_error, created_at, finished_at, ranking_started_at)
     VALUES ('s1', 'u1', '{}', '[]', 'done', '{}', 1, 'gemini', 'done', NULL, ?, ?, ?)`,
  ).run(NOW, NOW, NOW);
  const vacancy = db.prepare(
    `INSERT INTO vacancies (id, search_job_id, title, company, link, modality, location, salary, published_on, published_approx, topic, english, portals, dedupe_key, score, description)
     VALUES (?, 's1', 'Java', 'Acme', 'https://x', 'Remoto', 'México', '', '2026-11-20', 0, 'java', 'No verificado', 'occ', ?, 80, 'Spring')`,
  );
  vacancy.run("v1", "k-v1");
  vacancy.run("v2", "k-v2");
  db.prepare(
    "INSERT INTO exports (id, search_job_id, user_id, kind, sheet_url, created_at) VALUES ('e1', 's1', 'u1', 'xlsx', NULL, ?)",
  ).run(NOW);
  return db;
}

const count = (db: Database, table: string) =>
  Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n);

describe("migración 007: OpenRouter", () => {
  it("conserva todas las filas: conexiones, consentimientos, búsquedas, vacantes y exportaciones (SC-007)", () => {
    const db = preDb();
    migrate(db);
    assert.deepEqual(
      ["connections", "cv_consents", "search_jobs", "vacancies", "exports"].map((t) => count(db, t)),
      [3, 2, 1, 2, 1],
    );
    const gemini = db
      .prepare("SELECT tool, preferred_for_ranking, model FROM connections WHERE id = 'c1'")
      .get();
    assert.deepEqual([gemini?.tool, gemini?.preferred_for_ranking, gemini?.model], ["ai_gemini", 1, null]);
    const consent = db.prepare("SELECT provider, purpose FROM cv_consents WHERE id = 'k2'").get();
    assert.deepEqual([consent?.provider, consent?.purpose], ["anthropic", "studio"]);
    const job = db
      .prepare("SELECT ranking_provider, ranking_started_at FROM search_jobs WHERE id = 's1'")
      .get();
    assert.deepEqual([job?.ranking_provider, job?.ranking_started_at], ["gemini", NOW]);
    assert.equal(
      db.prepare("SELECT description FROM vacancies WHERE id = 'v1'").get()?.description,
      "Spring",
    );
  });

  it("acepta OpenRouter con su modelo en conexiones, consentimientos y búsquedas", () => {
    const db = preDb();
    migrate(db);
    db.prepare(
      `INSERT INTO connections (id, user_id, tool, status, secret, secret_hint, connected_at, last_checked_at, model)
       VALUES ('c4', 'u1', 'ai_openrouter', 'connected', x'00', 'abcd', ?, ?, 'acme/lector-1')`,
    ).run(NOW, NOW);
    db.prepare(
      "INSERT INTO cv_consents (id, user_id, provider, granted_at, text_version, purpose) VALUES ('k3', 'u1', 'openrouter', ?, 'v1', 'studio')",
    ).run(NOW);
    db.prepare(
      `INSERT INTO search_jobs (id, user_id, filters, portals, status, progress, with_ranking, ranking_provider, ranking_status, created_at)
       VALUES ('s2', 'u1', '{}', '[]', 'queued', '{}', 1, 'openrouter', 'pending', ?)`,
    ).run(NOW);
    assert.throws(() =>
      db
        .prepare(
          `INSERT INTO connections (id, user_id, tool, status, secret, connected_at, last_checked_at)
           VALUES ('c5', 'u1', 'ai_otro', 'connected', x'00', ?, ?)`,
        )
        .run(NOW, NOW),
    );
    assert.throws(() => db.prepare("UPDATE search_jobs SET ranking_provider = 'otro' WHERE id = 's2'").run());
  });

  it("mantiene las reglas: un preferido por persona, una conexión por herramienta y el borrado en cascada", () => {
    const db = preDb();
    migrate(db);
    assert.throws(() => db.prepare("UPDATE connections SET preferred_for_ranking = 1 WHERE id = 'c2'").run());
    assert.throws(() =>
      db
        .prepare(
          `INSERT INTO connections (id, user_id, tool, status, secret, connected_at, last_checked_at)
           VALUES ('c6', 'u1', 'ai_gemini', 'connected', x'00', ?, ?)`,
        )
        .run(NOW, NOW),
    );
    assert.ok(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
        .all()
        .map((r) => String(r.name))
        .includes("cv_consents_user"),
    );
    db.prepare("DELETE FROM search_jobs WHERE id = 's1'").run();
    assert.deepEqual([count(db, "vacancies"), count(db, "exports")], [0, 0], "las hijas siguen ligadas");
  });

  it("vuelve a encender las claves foráneas y no deja referencias rotas", () => {
    const db = preDb();
    migrate(db);
    assert.equal(Number(db.prepare("PRAGMA foreign_keys").get()?.foreign_keys), 1);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  });
});

// 005, data-model.md: la migración 008 suma Google Empleos (sin elegir de inicio) y, en las vacantes, la bolsa de
// origen y el enlace de respaldo. Reconstruye `portals`, que tiene hijas sin ON DELETE: no debe perder ni borrar nada.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Database, migrate, openDatabase } from "../../src/storage/db.js";

const NOW = "2026-12-03T00:00:00.000Z";

function preDb(): Database {
  const db = openDatabase(":memory:");
  migrate(db, { until: 7 });
  const user = db.prepare(
    "INSERT INTO users (id, email, name, role, status, created_at, updated_at) VALUES (?, ?, ?, 'user', 'active', ?, ?)",
  );
  user.run("u1", "ana@b.mx", "Ana", NOW, NOW);
  user.run("u2", "beto@b.mx", "Beto", NOW, NOW);
  const sel = db.prepare("INSERT INTO user_portal_selection (user_id, portal_id) VALUES (?, ?)");
  for (const p of ["occ", "linkedin", "indeed"]) sel.run("u1", p);
  sel.run("u2", "computrabajo");
  db.prepare("UPDATE portals SET active = 0 WHERE id = 'hireline'").run();
  const health = db.prepare(
    "INSERT INTO portal_health_events (id, portal_id, occurred_at, ok, error_message) VALUES (?, ?, ?, ?, ?)",
  );
  health.run("h1", "michael_page", NOW, 0, "El portal no respondió a tiempo");
  health.run("h2", "occ", NOW, 1, null);
  db.prepare(
    `INSERT INTO search_jobs (id, user_id, filters, portals, status, progress, with_ranking, ranking_provider, ranking_status, created_at)
     VALUES ('s1', 'u1', '{}', '["occ"]', 'done', '[]', 0, NULL, 'none', ?)`,
  ).run(NOW);
  db.prepare(
    `INSERT INTO vacancies (id, search_job_id, title, company, link, modality, location, salary, published_on, published_approx, topic, english, portals, dedupe_key)
     VALUES ('v1', 's1', 'Java', 'Acme', 'https://x', 'Remoto', 'México', '', '2026-12-01', 0, 'java', 'No verificado', '["occ"]', 'k1')`,
  ).run();
  return db;
}

const count = (db: Database, sql: string) => Number(db.prepare(sql).get()?.n);

describe("migración 008: Google Empleos", () => {
  it("conserva selecciones, historial de salud, búsquedas y vacantes (SC-006)", () => {
    const db = preDb();
    migrate(db);
    assert.deepEqual(
      db
        .prepare("SELECT user_id, portal_id FROM user_portal_selection ORDER BY user_id, portal_id")
        .all()
        .map((r) => `${r.user_id}:${r.portal_id}`),
      ["u1:indeed", "u1:linkedin", "u1:occ", "u2:computrabajo"],
    );
    assert.equal(count(db, "SELECT COUNT(*) AS n FROM portal_health_events"), 2);
    assert.equal(count(db, "SELECT COUNT(*) AS n FROM vacancies"), 1);
    assert.equal(count(db, "SELECT COUNT(*) AS n FROM search_jobs"), 1);
  });

  it("agrega Google Empleos activo, con Apify y sin elegir de inicio; los demás quedan como estaban", () => {
    const db = preDb();
    migrate(db);
    const rows = db
      .prepare("SELECT id, name, active, requires_connection, selected_by_default FROM portals ORDER BY id")
      .all()
      .map((r) => [r.id, r.name, Number(r.active), r.requires_connection, Number(r.selected_by_default)]);
    assert.deepEqual(rows, [
      ["computrabajo", "Computrabajo", 1, null, 1],
      ["google_jobs", "Google Empleos", 1, "apify", 0],
      ["hireline", "Hireline", 0, null, 1],
      ["indeed", "Indeed", 1, "apify", 1],
      ["linkedin", "LinkedIn", 1, "apify", 1],
      ["michael_page", "Michael Page", 1, null, 1],
      ["occ", "OCC", 1, "apify", 1],
    ]);
    assert.throws(() =>
      db.prepare("INSERT INTO portals (id, name, active) VALUES ('jobleads', 'JobLeads', 1)").run(),
    );
  });

  it("las vacantes aceptan la bolsa de origen y el enlace de respaldo, vacíos por omisión", () => {
    const db = preDb();
    migrate(db);
    const v1 = db.prepare("SELECT via, fallback_link FROM vacancies WHERE id = 'v1'").get();
    assert.deepEqual([v1?.via, v1?.fallback_link], [null, null]);
    db.prepare(
      "UPDATE vacancies SET via = 'JobLeads', fallback_link = 'https://www.google.com/search?q=x' WHERE id = 'v1'",
    ).run();
    assert.equal(db.prepare("SELECT via FROM vacancies WHERE id = 'v1'").get()?.via, "JobLeads");
  });

  it("las claves foráneas siguen encendidas y sin referencias rotas", () => {
    const db = preDb();
    migrate(db);
    assert.equal(Number(db.prepare("PRAGMA foreign_keys").get()?.foreign_keys), 1);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    assert.throws(() => db.prepare("INSERT INTO user_portal_selection VALUES ('u1', 'inventado')").run());
  });
});

import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { MIGRATION_001 } from "./migrations/001_init.js";
import { MIGRATION_002 } from "./migrations/002_vacancy_description.js";
import { MIGRATION_003 } from "./migrations/003_occ_via_apify.js";
import { MIGRATION_004 } from "./migrations/004_ranking_started_at.js";
import { MIGRATION_005 } from "./migrations/005_linkedin_studio.js";
import { MIGRATION_006 } from "./migrations/006_linkedin_publish.js";
import { MIGRATION_007 } from "./migrations/007_openrouter.js";
import { MIGRATION_008 } from "./migrations/008_google_jobs.js";
import { MIGRATION_009 } from "./migrations/009_studio_profile.js";

export type Database = DatabaseSync;

/** Migraciones numeradas, en orden. Nunca se edita una ya publicada: se agrega otra. */
const MIGRATIONS: readonly (readonly [number, string, MigrationOptions?])[] = [
  [1, MIGRATION_001],
  [2, MIGRATION_002],
  [3, MIGRATION_003],
  [4, MIGRATION_004],
  [5, MIGRATION_005],
  [6, MIGRATION_006],
  [7, MIGRATION_007, { foreignKeysOff: true }],
  [8, MIGRATION_008, { foreignKeysOff: true }],
  [9, MIGRATION_009],
];

export function openDatabase(path: string): Database {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON;");
  if (path !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  return db;
}

/** `until`: solo para pruebas, aplica las migraciones hasta esa versión (simula una base anterior). */
export function migrate(db: Database, options: { readonly until?: number } = {}): void {
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const applied = new Set(
    db
      .prepare("SELECT version FROM schema_migrations")
      .all()
      .map((r) => Number(r.version)),
  );
  for (const [version, sql, migrationOptions] of MIGRATIONS) {
    if (applied.has(version) || version > (options.until ?? Number.POSITIVE_INFINITY)) continue;
    applyMigration(db, version, sql, migrationOptions);
  }
}

export interface MigrationOptions {
  /**
   * 004: para reconstruir una tabla que tiene hijas con `ON DELETE CASCADE`. Con las claves foráneas encendidas, el
   * `DROP TABLE` borraría en cascada las hijas. El PRAGMA se apaga antes del `BEGIN`, porque dentro de una
   * transacción no hace nada; antes del `COMMIT` se revisa que no quede ninguna referencia rota.
   */
  readonly foreignKeysOff?: boolean;
}

/** Aplica una migración en su transacción y la registra. Exportada para probar `foreignKeysOff`. */
export function applyMigration(
  db: Database,
  version: number,
  sql: string,
  options: MigrationOptions = {},
): void {
  const fkOff = options.foreignKeysOff === true;
  if (fkOff) db.exec("PRAGMA foreign_keys = OFF;");
  try {
    db.exec("BEGIN");
    try {
      db.exec(sql);
      if (fkOff && db.prepare("PRAGMA foreign_key_check").all().length > 0)
        throw new Error(`La migración ${version} dejó referencias de clave foránea rotas.`);
      db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(
        version,
        new Date().toISOString(),
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  } finally {
    if (fkOff) db.exec("PRAGMA foreign_keys = ON;");
  }
}

/** Ejecuta `fn` dentro de una transacción. */
export function transaction<T>(db: Database, fn: () => T): T {
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

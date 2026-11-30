// 004, data-model.md: una migración que reconstruye una tabla con hijas corre con las claves foráneas apagadas, para
// que el DROP TABLE no borre en cascada; al terminar se revisan y se vuelven a encender, aunque falle.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyMigration, openDatabase } from "../../src/storage/db.js";

function base() {
  const db = openDatabase(":memory:");
  db.exec(`
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
    CREATE TABLE padre (id TEXT PRIMARY KEY, nombre TEXT NOT NULL);
    CREATE TABLE hija (id TEXT PRIMARY KEY, padre_id TEXT NOT NULL REFERENCES padre(id) ON DELETE CASCADE);
    INSERT INTO padre VALUES ('p1', 'uno');
    INSERT INTO hija VALUES ('h1', 'p1');
  `);
  return db;
}

const REBUILD = `
  CREATE TABLE padre_new (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, extra TEXT);
  INSERT INTO padre_new (id, nombre) SELECT id, nombre FROM padre;
  DROP TABLE padre;
  ALTER TABLE padre_new RENAME TO padre;
`;

const fkOn = (db: ReturnType<typeof base>) => Number(db.prepare("PRAGMA foreign_keys").get()?.foreign_keys);

describe("migraciones con las claves foráneas apagadas", () => {
  it("reconstruir la tabla padre no borra las hijas y deja las claves encendidas", () => {
    const db = base();
    applyMigration(db, 99, REBUILD, { foreignKeysOff: true });
    assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM hija").get()?.n), 1);
    assert.equal(fkOn(db), 1);
    db.prepare("DELETE FROM padre").run();
    assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM hija").get()?.n), 0, "la cascada sigue viva");
  });

  it("si la migración deja referencias rotas, deshace todo y vuelve a encender las claves", () => {
    const db = base();
    assert.throws(
      () => applyMigration(db, 99, `${REBUILD} DELETE FROM padre;`, { foreignKeysOff: true }),
      /clave/,
    );
    assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM padre").get()?.n), 1);
    assert.equal(db.prepare("SELECT version FROM schema_migrations").get(), undefined);
    assert.equal(fkOn(db), 1);
  });

  it("si el SQL falla, también deshace y vuelve a encender las claves", () => {
    const db = base();
    assert.throws(() => applyMigration(db, 99, "CREATE TABLE padre (x);", { foreignKeysOff: true }));
    assert.equal(fkOn(db), 1);
  });

  it("sin la opción, una migración normal sigue con las claves encendidas", () => {
    const db = base();
    applyMigration(db, 98, "CREATE TABLE otra (id TEXT);");
    assert.equal(fkOn(db), 1);
    assert.equal(Number(db.prepare("SELECT version FROM schema_migrations").get()?.version), 98);
  });
});

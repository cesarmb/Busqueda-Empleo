import { type Database, migrate, openDatabase } from "../../src/storage/db.js";

export function freshDb(): Database {
  const db = openDatabase(":memory:");
  migrate(db);
  return db;
}

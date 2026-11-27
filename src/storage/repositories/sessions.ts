import type { Database } from "../db.js";

export interface SessionRow {
  readonly idHash: string;
  readonly userId: string;
  readonly csrfToken: string;
  readonly createdAt: string;
  readonly lastSeenAt: string;
}

export function createSessionsRepo(db: Database) {
  const insert = db.prepare(
    "INSERT INTO sessions (id_hash, user_id, csrf_token, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)",
  );
  const select = db.prepare(
    "SELECT id_hash, user_id, csrf_token, created_at, last_seen_at FROM sessions WHERE id_hash = ?",
  );
  const touch = db.prepare("UPDATE sessions SET last_seen_at = ? WHERE id_hash = ?");
  const remove = db.prepare("DELETE FROM sessions WHERE id_hash = ?");
  const removeForUser = db.prepare("DELETE FROM sessions WHERE user_id = ?");
  const removeIdle = db.prepare("DELETE FROM sessions WHERE last_seen_at < ?");

  return {
    insert(row: SessionRow): void {
      insert.run(row.idHash, row.userId, row.csrfToken, row.createdAt, row.lastSeenAt);
    },
    find(idHash: string): SessionRow | undefined {
      const r = select.get(idHash);
      if (r === undefined) return undefined;
      return {
        idHash: String(r.id_hash),
        userId: String(r.user_id),
        csrfToken: String(r.csrf_token),
        createdAt: String(r.created_at),
        lastSeenAt: String(r.last_seen_at),
      };
    },
    touch(idHash: string, at: string): void {
      touch.run(at, idHash);
    },
    delete(idHash: string): void {
      remove.run(idHash);
    },
    deleteForUser(userId: string): void {
      removeForUser.run(userId);
    },
    deleteIdleBefore(iso: string): void {
      removeIdle.run(iso);
    },
  };
}

// Purga diaria (data-model.md, Retención): búsquedas y su contenido, y eventos de salud, a los 30 días;
// sesiones vencidas y estados de OAuth caducados. La auditoría no se purga (se conserva al menos 1 año).
import { type Database, transaction } from "../storage/db.js";
import { IDLE_TIMEOUT_MS } from "../web/session.js";

export const RETENTION_DAYS = 30;
const DAY_MS = 86_400_000;

export interface PurgeResult {
  readonly searches: number;
  readonly healthEvents: number;
  readonly sessions: number;
  readonly oauthStates: number;
}

export function purgeExpired(db: Database, now: Date): PurgeResult {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * DAY_MS).toISOString();
  const idleCutoff = new Date(now.getTime() - IDLE_TIMEOUT_MS).toISOString();
  return transaction(db, () => {
    // Las vacantes y exportaciones se van con su búsqueda (ON DELETE CASCADE). Una búsqueda en curso no se toca.
    const searches = db
      .prepare("DELETE FROM search_jobs WHERE created_at < ? AND status NOT IN ('queued', 'running')")
      .run(cutoff).changes;
    const healthEvents = db
      .prepare("DELETE FROM portal_health_events WHERE occurred_at < ?")
      .run(cutoff).changes;
    const sessions = db.prepare("DELETE FROM sessions WHERE last_seen_at < ?").run(idleCutoff).changes;
    const oauthStates = db
      .prepare("DELETE FROM oauth_states WHERE expires_at < ?")
      .run(now.toISOString()).changes;
    return {
      searches: Number(searches),
      healthEvents: Number(healthEvents),
      sessions: Number(sessions),
      oauthStates: Number(oauthStates),
    };
  });
}

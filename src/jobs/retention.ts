// Purga diaria (data-model.md, Retención): búsquedas y su contenido, y eventos de salud, a los 30 días;
// sesiones vencidas y estados de OAuth caducados. La auditoría no se purga (se conserva al menos 1 año).
// Estudio de LinkedIn (002, FR-027a): planes y borradores no aprobados, 90 días después del fin de su semana.
// Datos de terceros del estudio (003, FR-028): interacciones, comentarios recibidos y quién interactuó, a los 30 días.
import { mexicoToday } from "../domain/dates.js";
import { addDays } from "../domain/studio/week.js";
import { type Database, transaction } from "../storage/db.js";
import { IDLE_TIMEOUT_MS } from "../web/session.js";

export const RETENTION_DAYS = 30;
export const STUDIO_RETENTION_DAYS = 90;
const DAY_MS = 86_400_000;

export interface PurgeResult {
  readonly searches: number;
  readonly healthEvents: number;
  readonly sessions: number;
  readonly oauthStates: number;
  readonly studioWeeks: number;
  readonly studioDrafts: number;
  readonly studioInteractions: number;
  readonly studioReceived: number;
  readonly studioEngagers: number;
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
    // Una semana se va cuando su domingo (lunes + 6) más 90 días ya pasó: lunes < hoy - 96 días.
    const studioCutoff = addDays(mexicoToday(now), -(STUDIO_RETENTION_DAYS + 6));
    const studioDrafts = db
      .prepare("DELETE FROM studio_drafts WHERE week_start < ? AND approved_at IS NULL")
      .run(studioCutoff).changes;
    const studioWeeks = db.prepare("DELETE FROM studio_weeks WHERE week_start < ?").run(studioCutoff).changes;
    const studioInteractions = db
      .prepare("DELETE FROM studio_interactions WHERE created_at < ?")
      .run(cutoff).changes;
    const studioReceived = db
      .prepare("DELETE FROM studio_received_comments WHERE fetched_at < ?")
      .run(cutoff).changes;
    const studioEngagers = db.prepare("DELETE FROM studio_engagers WHERE fetched_at < ?").run(cutoff).changes;
    return {
      searches: Number(searches),
      healthEvents: Number(healthEvents),
      sessions: Number(sessions),
      oauthStates: Number(oauthStates),
      studioWeeks: Number(studioWeeks),
      studioDrafts: Number(studioDrafts),
      studioInteractions: Number(studioInteractions),
      studioReceived: Number(studioReceived),
      studioEngagers: Number(studioEngagers),
    };
  });
}

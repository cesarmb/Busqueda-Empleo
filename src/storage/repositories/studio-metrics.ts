// Lecturas de métricas de los posts propios (003, data-model.md): números con su fecha y su fuente. Se conservan
// mientras exista el borrador (FR-028).
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { MetricsInput, MetricsReading, MetricsSource } from "../../domain/studio/types.js";
import type { Database } from "../db.js";

export interface StudioMetricsRepo {
  add(userId: string, draftId: string, input: MetricsInput): MetricsReading;
  /** Las lecturas de un post, la más reciente primero. */
  list(userId: string, draftId: string): MetricsReading[];
}

type Row = Record<string, unknown>;

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export function createStudioMetricsRepo(db: Database, clock: Clock, ids: IdGenerator): StudioMetricsRepo {
  const insert = db.prepare(
    `INSERT INTO studio_metrics (id, user_id, draft_id, read_at, source, impressions, members_reached, reactions, comments, reshares)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const list = db.prepare(
    `SELECT id, draft_id, read_at, source, impressions, members_reached, reactions, comments, reshares
     FROM studio_metrics WHERE user_id = ? AND draft_id = ? ORDER BY read_at DESC, rowid DESC`,
  );
  const toReading = (r: Row): MetricsReading => ({
    id: String(r.id),
    draftId: String(r.draft_id),
    readAt: String(r.read_at),
    source: String(r.source) as MetricsSource,
    impressions: num(r.impressions),
    membersReached: num(r.members_reached),
    reactions: num(r.reactions),
    comments: num(r.comments),
    reshares: num(r.reshares),
  });
  return {
    add(userId, draftId, input) {
      const id = ids.next();
      const readAt = clock.now().toISOString();
      insert.run(
        id,
        userId,
        draftId,
        readAt,
        input.source,
        input.impressions,
        input.membersReached,
        input.reactions,
        input.comments,
        input.reshares,
      );
      return { id, draftId, readAt, ...input };
    },
    list(userId, draftId) {
      return list.all(userId, draftId).map(toReading);
    },
  };
}

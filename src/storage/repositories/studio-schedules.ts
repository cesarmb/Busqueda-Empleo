// Programaciones de posts en Publora (003, data-model.md). No guardan el texto del post: ese vive cifrado en su
// borrador. "Vigente" es la última que no se canceló ni falló.
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { Schedule, SchedulePatch, ScheduleStatus } from "../../domain/studio/types.js";
import type { Database } from "../db.js";

export interface ScheduleInput {
  readonly draftId: string;
  readonly postGroupId: string;
  readonly scheduledAt: string;
  readonly idempotencyKey: string;
}

export interface StudioSchedulesRepo {
  create(userId: string, input: ScheduleInput): Schedule;
  get(userId: string, id: string): Schedule | undefined;
  /** La programación vigente de un borrador: programada, sin confirmar o publicada. */
  current(userId: string, draftId: string): Schedule | undefined;
  listForUser(userId: string): Schedule[];
  /** De todas las personas: las que ya pasaron su hora y siguen sin confirmar (research R3). */
  due(nowIso: string): Schedule[];
  update(userId: string, id: string, patch: SchedulePatch): boolean;
}

type Row = Record<string, unknown>;

const COLUMNS =
  "id, user_id, draft_id, post_group_id, scheduled_at, status, idempotency_key, posted_urn, permalink, " +
  "published_at, last_checked_at, last_error, created_at, updated_at";

const text = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

function toSchedule(r: Row): Schedule {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    draftId: String(r.draft_id),
    postGroupId: String(r.post_group_id),
    scheduledAt: String(r.scheduled_at),
    status: String(r.status) as ScheduleStatus,
    idempotencyKey: String(r.idempotency_key),
    postedUrn: text(r.posted_urn),
    permalink: text(r.permalink),
    publishedAt: text(r.published_at),
    lastCheckedAt: text(r.last_checked_at),
    lastError: text(r.last_error),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

const PATCH_COLUMNS: Readonly<Record<keyof SchedulePatch, string>> = {
  status: "status",
  scheduledAt: "scheduled_at",
  postedUrn: "posted_urn",
  permalink: "permalink",
  publishedAt: "published_at",
  lastCheckedAt: "last_checked_at",
  lastError: "last_error",
};

export function createStudioSchedulesRepo(db: Database, clock: Clock, ids: IdGenerator): StudioSchedulesRepo {
  const insert = db.prepare(
    `INSERT INTO studio_schedules (id, user_id, draft_id, post_group_id, scheduled_at, status, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'scheduled', ?, ?, ?)`,
  );
  const one = db.prepare(`SELECT ${COLUMNS} FROM studio_schedules WHERE user_id = ? AND id = ?`);
  const current = db.prepare(
    `SELECT ${COLUMNS} FROM studio_schedules WHERE user_id = ? AND draft_id = ?
     AND status IN ('scheduled', 'unconfirmed', 'published') ORDER BY created_at DESC, rowid DESC LIMIT 1`,
  );
  const mine = db.prepare(
    `SELECT ${COLUMNS} FROM studio_schedules WHERE user_id = ? ORDER BY scheduled_at, rowid`,
  );
  const due = db.prepare(
    `SELECT ${COLUMNS} FROM studio_schedules WHERE status IN ('scheduled', 'unconfirmed') AND scheduled_at <= ?
     ORDER BY scheduled_at, rowid`,
  );
  return {
    create(userId, input) {
      const id = ids.next();
      const now = clock.now().toISOString();
      insert.run(
        id,
        userId,
        input.draftId,
        input.postGroupId,
        input.scheduledAt,
        input.idempotencyKey,
        now,
        now,
      );
      const created = this.get(userId, id);
      if (created === undefined) throw new Error("No se pudo guardar la programación");
      return created;
    },
    get(userId, id) {
      const r = one.get(userId, id);
      return r === undefined ? undefined : toSchedule(r);
    },
    current(userId, draftId) {
      const r = current.get(userId, draftId);
      return r === undefined ? undefined : toSchedule(r);
    },
    listForUser(userId) {
      return mine.all(userId).map(toSchedule);
    },
    due(nowIso) {
      return due.all(nowIso).map(toSchedule);
    },
    update(userId, id, patch) {
      const entries = (Object.keys(PATCH_COLUMNS) as (keyof SchedulePatch)[]).filter(
        (k) => patch[k] !== undefined,
      );
      const sets = [...entries.map((k) => `${PATCH_COLUMNS[k]} = ?`), "updated_at = ?"];
      const values = [...entries.map((k) => patch[k] ?? null), clock.now().toISOString()];
      const sql = `UPDATE studio_schedules SET ${sets.join(", ")} WHERE user_id = ? AND id = ?`;
      return Number(db.prepare(sql).run(...values, userId, id).changes) > 0;
    },
  };
}

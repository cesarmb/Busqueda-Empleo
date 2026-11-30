// Comentarios y respuestas de la persona (003, data-model.md). El contenido va cifrado porque guarda el texto ajeno
// al que responde; se borran a los 30 días (FR-028).
import type { Cipher } from "../../adapters/crypto.js";
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type {
  Interaction,
  InteractionContent,
  InteractionInput,
  InteractionKind,
  InteractionPatch,
  InteractionStatus,
} from "../../domain/studio/types.js";
import type { Database } from "../db.js";

export interface StudioInteractionsRepo {
  create(userId: string, input: InteractionInput): Interaction;
  get(userId: string, id: string): Interaction | undefined;
  listForWeek(userId: string, weekStart: string): Interaction[];
  /** Interacciones que cuentan para la meta: publicadas o marcadas como hechas (FR-016). */
  countDone(userId: string, weekStart: string): number;
  update(userId: string, id: string, patch: InteractionPatch): boolean;
}

type Row = Record<string, unknown>;

const COLUMNS =
  "id, user_id, week_start, kind, target_urn, parent_comment_urn, account_index, content, score_total, " +
  "exception_reason, status, published_urn, created_at, updated_at";

export function createStudioInteractionsRepo(
  db: Database,
  clock: Clock,
  ids: IdGenerator,
  cipher: Cipher,
): StudioInteractionsRepo {
  const toInteraction = (r: Row): Interaction => ({
    id: String(r.id),
    userId: String(r.user_id),
    weekStart: String(r.week_start),
    kind: String(r.kind) as InteractionKind,
    targetUrn: String(r.target_urn),
    parentCommentUrn: r.parent_comment_urn === null ? null : String(r.parent_comment_urn),
    accountIndex: r.account_index === null ? null : Number(r.account_index),
    content: JSON.parse(cipher.decryptText(r.content as Uint8Array)) as InteractionContent,
    scoreTotal: r.score_total === null ? null : Number(r.score_total),
    exceptionReason: r.exception_reason === null ? null : String(r.exception_reason),
    status: String(r.status) as InteractionStatus,
    publishedUrn: r.published_urn === null ? null : String(r.published_urn),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });
  const insert = db.prepare(
    `INSERT INTO studio_interactions (id, user_id, week_start, kind, target_urn, parent_comment_urn, account_index,
       content, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
  );
  const one = db.prepare(`SELECT ${COLUMNS} FROM studio_interactions WHERE user_id = ? AND id = ?`);
  const week = db.prepare(
    `SELECT ${COLUMNS} FROM studio_interactions WHERE user_id = ? AND week_start = ? ORDER BY created_at, rowid`,
  );
  const done = db.prepare(
    "SELECT COUNT(*) AS n FROM studio_interactions WHERE user_id = ? AND week_start = ? AND status IN ('published', 'done_manual')",
  );
  return {
    create(userId, input) {
      const id = ids.next();
      const now = clock.now().toISOString();
      insert.run(
        id,
        userId,
        input.weekStart,
        input.kind,
        input.targetUrn,
        input.parentCommentUrn,
        input.accountIndex,
        cipher.encrypt(JSON.stringify(input.content)),
        now,
        now,
      );
      const created = this.get(userId, id);
      if (created === undefined) throw new Error("No se pudo guardar la interacción");
      return created;
    },
    get(userId, id) {
      const r = one.get(userId, id);
      return r === undefined ? undefined : toInteraction(r);
    },
    listForWeek(userId, weekStart) {
      return week.all(userId, weekStart).map(toInteraction);
    },
    countDone(userId, weekStart) {
      return Number(done.get(userId, weekStart)?.n ?? 0);
    },
    update(userId, id, patch) {
      const sets: string[] = [];
      const values: (string | number | null | Uint8Array)[] = [];
      const set = (column: string, value: string | number | null | Uint8Array) => {
        sets.push(`${column} = ?`);
        values.push(value);
      };
      if (patch.content !== undefined) set("content", cipher.encrypt(JSON.stringify(patch.content)));
      if (patch.scoreTotal !== undefined) set("score_total", patch.scoreTotal);
      if (patch.exceptionReason !== undefined) set("exception_reason", patch.exceptionReason);
      if (patch.status !== undefined) set("status", patch.status);
      if (patch.publishedUrn !== undefined) set("published_urn", patch.publishedUrn);
      if (patch.weekStart !== undefined) set("week_start", patch.weekStart);
      set("updated_at", clock.now().toISOString());
      const sql = `UPDATE studio_interactions SET ${sets.join(", ")} WHERE user_id = ? AND id = ?`;
      return Number(db.prepare(sql).run(...values, userId, id).changes) > 0;
    },
  };
}

// Borradores del estudio (tarjetas del tablero). El contenido y el motivo de excepción van cifrados; en claro solo
// lo que se usa para consultar y purgar (002, data-model.md, FR-027).
import type { Cipher } from "../../adapters/crypto.js";
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type {
  Draft,
  DraftContent,
  DraftInput,
  DraftPatch,
  DraftScores,
  DraftStatus,
  StudioLanguage,
} from "../../domain/studio/types.js";
import type { Database } from "../db.js";

export interface StudioDraftsRepo {
  create(userId: string, input: DraftInput): Draft;
  get(userId: string, id: string): Draft | undefined;
  /** Los de una semana, en el orden en que se crearon. */
  listForWeek(userId: string, weekStart: string): Draft[];
  update(userId: string, id: string, patch: DraftPatch): boolean;
  remove(userId: string, id: string): boolean;
}

type Row = Record<string, unknown>;

const COLUMNS =
  "id, user_id, week_start, day_index, status, language, formula_id, content, score_total, scores, approved_at, " +
  "exception_reason, created_at, updated_at";

export function createStudioDraftsRepo(
  db: Database,
  clock: Clock,
  ids: IdGenerator,
  cipher: Cipher,
): StudioDraftsRepo {
  const toDraft = (r: Row): Draft => ({
    id: String(r.id),
    userId: String(r.user_id),
    weekStart: String(r.week_start),
    dayIndex: r.day_index === null ? null : Number(r.day_index),
    status: String(r.status) as DraftStatus,
    language: String(r.language) as StudioLanguage,
    formulaId: r.formula_id === null ? null : String(r.formula_id),
    content: JSON.parse(cipher.decryptText(r.content as Uint8Array)) as DraftContent,
    scoreTotal: r.score_total === null ? null : Number(r.score_total),
    scores: r.scores === null ? null : (JSON.parse(String(r.scores)) as DraftScores),
    approvedAt: r.approved_at === null ? null : String(r.approved_at),
    exceptionReason:
      r.exception_reason === null ? null : cipher.decryptText(r.exception_reason as Uint8Array),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  const one = db.prepare(`SELECT ${COLUMNS} FROM studio_drafts WHERE user_id = ? AND id = ?`);
  const week = db.prepare(
    `SELECT ${COLUMNS} FROM studio_drafts WHERE user_id = ? AND week_start = ? ORDER BY created_at, rowid`,
  );
  const insert = db.prepare(
    "INSERT INTO studio_drafts (id, user_id, week_start, day_index, status, language, formula_id, content, " +
      "score_total, scores, approved_at, exception_reason, created_at, updated_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?)",
  );
  const drop = db.prepare("DELETE FROM studio_drafts WHERE user_id = ? AND id = ?");

  return {
    create(userId, input) {
      const id = ids.next();
      const now = clock.now().toISOString();
      insert.run(
        id,
        userId,
        input.weekStart,
        input.dayIndex,
        input.status,
        input.language,
        input.formulaId,
        cipher.encrypt(JSON.stringify(input.content)),
        now,
        now,
      );
      const created = this.get(userId, id);
      if (created === undefined) throw new Error("No se pudo guardar el borrador");
      return created;
    },
    get(userId, id) {
      const r = one.get(userId, id);
      return r === undefined ? undefined : toDraft(r);
    },
    listForWeek(userId, weekStart) {
      return week.all(userId, weekStart).map(toDraft);
    },
    update(userId, id, patch) {
      const sets: string[] = [];
      const values: (string | number | null | Uint8Array)[] = [];
      const set = (column: string, value: string | number | null | Uint8Array) => {
        sets.push(`${column} = ?`);
        values.push(value);
      };
      if (patch.status !== undefined) set("status", patch.status);
      if (patch.language !== undefined) set("language", patch.language);
      if (patch.formulaId !== undefined) set("formula_id", patch.formulaId);
      if (patch.dayIndex !== undefined) set("day_index", patch.dayIndex);
      if (patch.content !== undefined) set("content", cipher.encrypt(JSON.stringify(patch.content)));
      if (patch.scoreTotal !== undefined) set("score_total", patch.scoreTotal);
      if (patch.scores !== undefined)
        set("scores", patch.scores === null ? null : JSON.stringify(patch.scores));
      if (patch.approvedAt !== undefined) set("approved_at", patch.approvedAt);
      if (patch.exceptionReason !== undefined)
        set(
          "exception_reason",
          patch.exceptionReason === null ? null : cipher.encrypt(patch.exceptionReason),
        );
      set("updated_at", clock.now().toISOString());
      const sql = `UPDATE studio_drafts SET ${sets.join(", ")} WHERE user_id = ? AND id = ?`;
      return Number(db.prepare(sql).run(...values, userId, id).changes) > 0;
    },
    remove(userId, id) {
      return Number(drop.run(userId, id).changes) > 0;
    },
  };
}

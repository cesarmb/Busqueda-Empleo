// Comentarios que recibieron los posts propios (003, data-model.md). Son datos de terceros: van cifrados y se borran
// 30 días después de traídos (FR-028). Volver a traerlos actualiza los que ya estaban.
import type { Cipher } from "../../adapters/crypto.js";
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { ReceivedComment, ReceivedCommentInput } from "../../domain/studio/types.js";
import { type Database, transaction } from "../db.js";

export interface StudioReceivedRepo {
  upsertMany(userId: string, draftId: string, items: readonly ReceivedCommentInput[]): void;
  list(userId: string, draftId: string): ReceivedComment[];
  get(userId: string, id: string): ReceivedComment | undefined;
  markReplied(userId: string, id: string): boolean;
  /** Marca respondido el comentario de primer nivel al que apunta una respuesta publicada. */
  markRepliedByUrn(userId: string, commentUrn: string): boolean;
}

type Row = Record<string, unknown>;

interface Sealed {
  readonly authorName: string;
  readonly authorHeadline: string;
  readonly authorUrl: string | null;
  readonly text: string;
}

const COLUMNS = "id, draft_id, comment_urn, content, commented_at, replied, fetched_at";

export function createStudioReceivedRepo(
  db: Database,
  clock: Clock,
  ids: IdGenerator,
  cipher: Cipher,
): StudioReceivedRepo {
  const toComment = (r: Row): ReceivedComment => {
    const sealed = JSON.parse(cipher.decryptText(r.content as Uint8Array)) as Sealed;
    return {
      id: String(r.id),
      draftId: String(r.draft_id),
      commentUrn: String(r.comment_urn),
      ...sealed,
      commentedAt: String(r.commented_at),
      replied: Number(r.replied) === 1,
      fetchedAt: String(r.fetched_at),
    };
  };
  const upsert = db.prepare(
    `INSERT INTO studio_received_comments (id, user_id, draft_id, comment_urn, content, commented_at, replied, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, comment_urn) DO UPDATE SET content = excluded.content, fetched_at = excluded.fetched_at,
       replied = MAX(replied, excluded.replied)`,
  );
  const list = db.prepare(
    `SELECT ${COLUMNS} FROM studio_received_comments WHERE user_id = ? AND draft_id = ? ORDER BY commented_at, rowid`,
  );
  const one = db.prepare(`SELECT ${COLUMNS} FROM studio_received_comments WHERE user_id = ? AND id = ?`);
  const replied = db.prepare("UPDATE studio_received_comments SET replied = 1 WHERE user_id = ? AND id = ?");
  const repliedByUrn = db.prepare(
    "UPDATE studio_received_comments SET replied = 1 WHERE user_id = ? AND comment_urn = ?",
  );
  return {
    upsertMany(userId, draftId, items) {
      const now = clock.now().toISOString();
      transaction(db, () => {
        for (const item of items) {
          const sealed: Sealed = {
            authorName: item.authorName,
            authorHeadline: item.authorHeadline,
            authorUrl: item.authorUrl,
            text: item.text,
          };
          upsert.run(
            ids.next(),
            userId,
            draftId,
            item.commentUrn,
            cipher.encrypt(JSON.stringify(sealed)),
            item.commentedAt,
            item.replied ? 1 : 0,
            now,
          );
        }
      });
    },
    list(userId, draftId) {
      return list.all(userId, draftId).map(toComment);
    },
    get(userId, id) {
      const r = one.get(userId, id);
      return r === undefined ? undefined : toComment(r);
    },
    markReplied(userId, id) {
      return Number(replied.run(userId, id).changes) > 0;
    },
    markRepliedByUrn(userId, commentUrn) {
      return Number(repliedByUrn.run(userId, commentUrn).changes) > 0;
    },
  };
}

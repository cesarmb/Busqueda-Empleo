// Quién reaccionó o comentó un post propio (003, data-model.md). Nombre, titular, empresa y perfil son datos de
// terceros: van cifrados y se borran 30 días después de traídos (FR-028). Traerlos otra vez reemplaza la lista.
import type { Cipher } from "../../adapters/crypto.js";
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { ClassSource, Engager, EngagerClass, EngagerInput } from "../../domain/studio/types.js";
import { type Database, transaction } from "../db.js";

export interface StudioEngagersRepo {
  replace(userId: string, draftId: string, items: readonly EngagerInput[]): void;
  list(userId: string, draftId: string): Engager[];
  get(userId: string, id: string): Engager | undefined;
  setClass(userId: string, id: string, value: EngagerClass, reason: string, source: ClassSource): boolean;
}

type Row = Record<string, unknown>;

interface Sealed {
  readonly name: string;
  readonly headline: string;
  readonly company: string | null;
  readonly profileUrl: string | null;
}

const COLUMNS = "id, draft_id, content, kind, class, class_reason, class_source, fetched_at";

export function createStudioEngagersRepo(
  db: Database,
  clock: Clock,
  ids: IdGenerator,
  cipher: Cipher,
): StudioEngagersRepo {
  const toEngager = (r: Row): Engager => ({
    id: String(r.id),
    draftId: String(r.draft_id),
    ...(JSON.parse(cipher.decryptText(r.content as Uint8Array)) as Sealed),
    kind: String(r.kind) as Engager["kind"],
    class: String(r.class) as EngagerClass,
    classReason: String(r.class_reason),
    classSource: String(r.class_source) as ClassSource,
    fetchedAt: String(r.fetched_at),
  });
  const clear = db.prepare("DELETE FROM studio_engagers WHERE user_id = ? AND draft_id = ?");
  const insert = db.prepare(
    `INSERT INTO studio_engagers (id, user_id, draft_id, content, kind, class, class_reason, class_source, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const list = db.prepare(
    `SELECT ${COLUMNS} FROM studio_engagers WHERE user_id = ? AND draft_id = ? ORDER BY rowid`,
  );
  const one = db.prepare(`SELECT ${COLUMNS} FROM studio_engagers WHERE user_id = ? AND id = ?`);
  const setClass = db.prepare(
    "UPDATE studio_engagers SET class = ?, class_reason = ?, class_source = ? WHERE user_id = ? AND id = ?",
  );
  return {
    replace(userId, draftId, items) {
      const now = clock.now().toISOString();
      transaction(db, () => {
        clear.run(userId, draftId);
        for (const item of items) {
          const sealed: Sealed = {
            name: item.name,
            headline: item.headline,
            company: item.company,
            profileUrl: item.profileUrl,
          };
          insert.run(
            ids.next(),
            userId,
            draftId,
            cipher.encrypt(JSON.stringify(sealed)),
            item.kind,
            item.class,
            item.classReason,
            item.classSource,
            now,
          );
        }
      });
    },
    list(userId, draftId) {
      return list.all(userId, draftId).map(toEngager);
    },
    get(userId, id) {
      const r = one.get(userId, id);
      return r === undefined ? undefined : toEngager(r);
    },
    setClass(userId, id, value, reason, source) {
      return Number(setClass.run(value, reason, source, userId, id).changes) > 0;
    },
  };
}

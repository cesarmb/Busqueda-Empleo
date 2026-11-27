import type { Cipher } from "../../adapters/crypto.js";
import type { Clock } from "../../domain/ports.js";
import type { Database } from "../db.js";

export interface CvInfo {
  readonly fileName: string;
  readonly uploadedAt: string;
}

export interface StoredCv extends CvInfo {
  readonly data: Uint8Array;
}

/** Un CV por usuario, cifrado en reposo (FR-017c). Ninguna ruta lo devuelve. */
export interface CvsRepo {
  save(userId: string, fileName: string, data: Uint8Array): void;
  get(userId: string): StoredCv | undefined;
  info(userId: string): CvInfo | undefined;
  remove(userId: string): void;
}

export function createCvsRepo(db: Database, clock: Clock, cipher: Cipher): CvsRepo {
  const upsert = db.prepare(
    `INSERT INTO cvs (user_id, file_name, content, uploaded_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET file_name = excluded.file_name, content = excluded.content,
       uploaded_at = excluded.uploaded_at`,
  );
  const select = db.prepare("SELECT file_name, content, uploaded_at FROM cvs WHERE user_id = ?");
  const selectInfo = db.prepare("SELECT file_name, uploaded_at FROM cvs WHERE user_id = ?");
  const remove = db.prepare("DELETE FROM cvs WHERE user_id = ?");

  return {
    save(userId, fileName, data) {
      upsert.run(userId, fileName, cipher.encrypt(data), clock.now().toISOString());
    },
    get(userId) {
      const r = select.get(userId);
      if (r === undefined) return undefined;
      return {
        fileName: String(r.file_name),
        uploadedAt: String(r.uploaded_at),
        data: new Uint8Array(cipher.decrypt(r.content as Uint8Array)),
      };
    },
    info(userId) {
      const r = selectInfo.get(userId);
      return r === undefined
        ? undefined
        : { fileName: String(r.file_name), uploadedAt: String(r.uploaded_at) };
    },
    remove(userId) {
      remove.run(userId);
    },
  };
}

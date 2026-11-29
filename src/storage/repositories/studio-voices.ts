// Perfil de voz del estudio, cifrado (002, FR-005, FR-027).
import type { Cipher } from "../../adapters/crypto.js";
import type { Clock } from "../../domain/ports.js";
import type { Voice } from "../../domain/studio/types.js";
import type { Database } from "../db.js";

export interface StudioVoicesRepo {
  get(userId: string): Voice | undefined;
  save(userId: string, voice: Voice): void;
}

export function createStudioVoicesRepo(db: Database, clock: Clock, cipher: Cipher): StudioVoicesRepo {
  const byUser = db.prepare("SELECT content FROM studio_voices WHERE user_id = ?");
  const upsert = db.prepare(
    "INSERT INTO studio_voices (user_id, content, updated_at) VALUES (?, ?, ?) " +
      "ON CONFLICT(user_id) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at",
  );
  return {
    get(userId) {
      const r = byUser.get(userId);
      return r === undefined ? undefined : (JSON.parse(cipher.decryptText(r.content as Uint8Array)) as Voice);
    },
    save(userId, voice) {
      upsert.run(userId, cipher.encrypt(JSON.stringify(voice)), clock.now().toISOString());
    },
  };
}

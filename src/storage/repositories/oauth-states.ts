import type { Cipher } from "../../adapters/crypto.js";
import type { Clock } from "../../domain/ports.js";
import type { Database } from "../db.js";

export type OAuthPurpose = "login" | "connect_sheets";

/** 10 minutos de vigencia para completar la autorización. */
export const OAUTH_STATE_TTL_MS = 10 * 60_000;

export interface OAuthStatesRepo {
  save(state: string, verifier: string, purpose: OAuthPurpose, userId: string | null): void;
  /** Devuelve y borra el estado (un solo uso). null si no existe, venció o es de otro propósito. */
  take(
    state: string,
    purpose: OAuthPurpose,
  ): { readonly verifier: string; readonly userId: string | null } | null;
}

export function createOAuthStatesRepo(db: Database, clock: Clock, cipher: Cipher): OAuthStatesRepo {
  const insert = db.prepare(
    "INSERT INTO oauth_states (state, code_verifier, purpose, user_id, expires_at) VALUES (?, ?, ?, ?, ?)",
  );
  const select = db.prepare(
    "SELECT code_verifier, purpose, user_id, expires_at FROM oauth_states WHERE state = ?",
  );
  const remove = db.prepare("DELETE FROM oauth_states WHERE state = ?");
  const purge = db.prepare("DELETE FROM oauth_states WHERE expires_at < ?");

  return {
    save(state, verifier, purpose, userId) {
      const now = clock.now();
      purge.run(now.toISOString());
      const expires = new Date(now.getTime() + OAUTH_STATE_TTL_MS).toISOString();
      insert.run(state, cipher.encrypt(verifier), purpose, userId, expires);
    },
    take(state, purpose) {
      if (state === "") return null;
      const row = select.get(state);
      if (row === undefined) return null;
      remove.run(state);
      if (String(row.purpose) !== purpose) return null;
      if (Date.parse(String(row.expires_at)) < clock.now().getTime()) return null;
      return {
        verifier: cipher.decryptText(row.code_verifier as Uint8Array),
        userId: row.user_id === null ? null : String(row.user_id),
      };
    },
  };
}

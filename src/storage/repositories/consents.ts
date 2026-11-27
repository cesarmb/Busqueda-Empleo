import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { AiProvider } from "../../domain/ranking-provider.js";
import { type Database, transaction } from "../db.js";

export interface Consent {
  readonly id: string;
  readonly provider: AiProvider;
  readonly grantedAt: string;
  readonly revokedAt: string | null;
  readonly textVersion: string;
}

/** Consentimiento por proveedor con historial completo (FR-017d1, FR-017f, FR-017g). */
export interface ConsentsRepo {
  grant(userId: string, provider: AiProvider, textVersion: string): void;
  /** false si no había uno vigente. */
  revoke(userId: string, provider: AiProvider): boolean;
  active(userId: string, provider: AiProvider): Consent | undefined;
  history(userId: string): Consent[];
}

type Row = Record<string, unknown>;

function toConsent(r: Row): Consent {
  return {
    id: String(r.id),
    provider: String(r.provider) as AiProvider,
    grantedAt: String(r.granted_at),
    revokedAt: r.revoked_at === null ? null : String(r.revoked_at),
    textVersion: String(r.text_version),
  };
}

const COLUMNS = "id, provider, granted_at, revoked_at, text_version";

export function createConsentsRepo(db: Database, clock: Clock, ids: IdGenerator): ConsentsRepo {
  const insert = db.prepare(
    "INSERT INTO cv_consents (id, user_id, provider, granted_at, revoked_at, text_version) VALUES (?, ?, ?, ?, NULL, ?)",
  );
  const activeRow = db.prepare(
    `SELECT ${COLUMNS} FROM cv_consents WHERE user_id = ? AND provider = ? AND revoked_at IS NULL ORDER BY granted_at DESC, rowid DESC LIMIT 1`,
  );
  const revokeRows = db.prepare(
    "UPDATE cv_consents SET revoked_at = ? WHERE user_id = ? AND provider = ? AND revoked_at IS NULL",
  );
  const historyRows = db.prepare(
    `SELECT ${COLUMNS} FROM cv_consents WHERE user_id = ? ORDER BY granted_at DESC, rowid DESC`,
  );

  return {
    grant(userId, provider, textVersion) {
      transaction(db, () => {
        const now = clock.now().toISOString();
        // Un consentimiento nuevo reemplaza al vigente (por ejemplo, tras cambiar el texto).
        revokeRows.run(now, userId, provider);
        insert.run(ids.next(), userId, provider, now, textVersion);
      });
    },
    revoke(userId, provider) {
      return Number(revokeRows.run(clock.now().toISOString(), userId, provider).changes) > 0;
    },
    active(userId, provider) {
      const r = activeRow.get(userId, provider);
      return r === undefined ? undefined : toConsent(r);
    },
    history(userId) {
      return historyRows.all(userId).map(toConsent);
    },
  };
}

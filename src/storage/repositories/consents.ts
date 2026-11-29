import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { AiProvider } from "../../domain/ranking-provider.js";
import { type Database, transaction } from "../db.js";

/** Para qué se dio: calcular el ranking (001) o escribir en el estudio de LinkedIn (002, FR-015a). */
export type ConsentPurpose = "ranking" | "studio";

export interface Consent {
  readonly id: string;
  readonly provider: AiProvider;
  readonly purpose: ConsentPurpose;
  readonly grantedAt: string;
  readonly revokedAt: string | null;
  readonly textVersion: string;
}

/**
 * Consentimiento por proveedor y propósito con historial completo (FR-017d1, FR-017f, FR-017g; 002 FR-015a,
 * FR-015b). Sin propósito es el del ranking, como antes de la 002.
 */
export interface ConsentsRepo {
  grant(userId: string, provider: AiProvider, textVersion: string, purpose?: ConsentPurpose): void;
  /** false si no había uno vigente. */
  revoke(userId: string, provider: AiProvider, purpose?: ConsentPurpose): boolean;
  active(userId: string, provider: AiProvider, purpose?: ConsentPurpose): Consent | undefined;
  history(userId: string): Consent[];
}

type Row = Record<string, unknown>;

function toConsent(r: Row): Consent {
  return {
    id: String(r.id),
    provider: String(r.provider) as AiProvider,
    purpose: String(r.purpose) as ConsentPurpose,
    grantedAt: String(r.granted_at),
    revokedAt: r.revoked_at === null ? null : String(r.revoked_at),
    textVersion: String(r.text_version),
  };
}

const COLUMNS = "id, provider, purpose, granted_at, revoked_at, text_version";

export function createConsentsRepo(db: Database, clock: Clock, ids: IdGenerator): ConsentsRepo {
  const insert = db.prepare(
    "INSERT INTO cv_consents (id, user_id, provider, purpose, granted_at, revoked_at, text_version) VALUES (?, ?, ?, ?, ?, NULL, ?)",
  );
  const activeRow = db.prepare(
    `SELECT ${COLUMNS} FROM cv_consents WHERE user_id = ? AND provider = ? AND purpose = ? AND revoked_at IS NULL ORDER BY granted_at DESC, rowid DESC LIMIT 1`,
  );
  const revokeRows = db.prepare(
    "UPDATE cv_consents SET revoked_at = ? WHERE user_id = ? AND provider = ? AND purpose = ? AND revoked_at IS NULL",
  );
  const historyRows = db.prepare(
    `SELECT ${COLUMNS} FROM cv_consents WHERE user_id = ? ORDER BY granted_at DESC, rowid DESC`,
  );

  return {
    grant(userId, provider, textVersion, purpose = "ranking") {
      transaction(db, () => {
        const now = clock.now().toISOString();
        // Un consentimiento nuevo reemplaza al vigente del mismo propósito (por ejemplo, tras cambiar el texto).
        revokeRows.run(now, userId, provider, purpose);
        insert.run(ids.next(), userId, provider, purpose, now, textVersion);
      });
    },
    revoke(userId, provider, purpose = "ranking") {
      return Number(revokeRows.run(clock.now().toISOString(), userId, provider, purpose).changes) > 0;
    },
    active(userId, provider, purpose = "ranking") {
      const r = activeRow.get(userId, provider, purpose);
      return r === undefined ? undefined : toConsent(r);
    },
    history(userId) {
      return historyRows.all(userId).map(toConsent);
    },
  };
}

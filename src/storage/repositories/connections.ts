// Conexiones por usuario con secretos cifrados (FR-026, FR-028): Google Sheets, Apify y las llaves de IA.
import type { Cipher } from "../../adapters/crypto.js";
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { AiProvider } from "../../domain/ranking-provider.js";
import { type Database, transaction } from "../db.js";

export type ConnectionTool =
  | "google_sheets"
  | "apify"
  | "ai_anthropic"
  | "ai_openai"
  | "ai_gemini"
  | "publora";
export type ConnectionStatus = "connected" | "expired" | "revoked";

/** Lo que se puede mostrar de una conexión: nunca el secreto, solo sus últimos 4 caracteres. */
export interface ConnectionInfo {
  readonly tool: ConnectionTool;
  readonly status: ConnectionStatus;
  readonly hint: string | null;
  readonly preferred: boolean;
  readonly connectedAt: string;
}

export interface ConnectionsRepo {
  /** Guarda (o reemplaza) el secreto ya validado y deja la conexión vigente. */
  saveSecret(userId: string, tool: ConnectionTool, secret: string): void;
  /** Igual que `saveSecret`; si es el único proveedor de IA vigente, queda preferido (FR-017e1). */
  saveAiKey(userId: string, provider: AiProvider, apiKey: string): void;
  list(userId: string): ConnectionInfo[];
  /** Elige el proveedor del ranking entre los conectados; false si ese proveedor no está conectado. */
  setPreferred(userId: string, provider: AiProvider): boolean;
  /** Proveedor elegido para el ranking, solo si su conexión está vigente. */
  preferredAi(userId: string): { readonly provider: AiProvider; readonly apiKey: string } | undefined;
  status(userId: string, tool: ConnectionTool): ConnectionStatus | undefined;
  /** Secreto descifrado de una conexión vigente; undefined si no existe o caducó. */
  secretFor(userId: string, tool: ConnectionTool): string | undefined;
  /** FR-029: la llave dejó de funcionar; el usuario debe reconectarla. */
  markExpired(userId: string, tool: ConnectionTool): void;
  /** Borra la conexión y su secreto. */
  remove(userId: string, tool: ConnectionTool): void;
}

export function aiTool(provider: AiProvider): ConnectionTool {
  return `ai_${provider}`;
}

export function createConnectionsRepo(
  db: Database,
  clock: Clock,
  ids: IdGenerator,
  cipher: Cipher,
): ConnectionsRepo {
  const upsert = db.prepare(
    `INSERT INTO connections (id, user_id, tool, status, secret, secret_hint, preferred_for_ranking, connected_at, last_checked_at)
     VALUES (?, ?, ?, 'connected', ?, ?, 0, ?, ?)
     ON CONFLICT (user_id, tool) DO UPDATE SET status = 'connected', secret = excluded.secret,
       secret_hint = excluded.secret_hint, connected_at = excluded.connected_at,
       last_checked_at = excluded.last_checked_at`,
  );
  const all = db.prepare(
    `SELECT tool, status, secret_hint, preferred_for_ranking, connected_at FROM connections
     WHERE user_id = ? ORDER BY connected_at, rowid`,
  );
  const hasPreferred = db.prepare(
    "SELECT 1 FROM connections WHERE user_id = ? AND preferred_for_ranking = 1 AND status = 'connected'",
  );
  const connectedAis = db.prepare(
    "SELECT tool FROM connections WHERE user_id = ? AND tool LIKE 'ai_%' AND status = 'connected' ORDER BY connected_at, rowid",
  );
  const clearPreferred = db.prepare("UPDATE connections SET preferred_for_ranking = 0 WHERE user_id = ?");
  const markPreferred = db.prepare(
    "UPDATE connections SET preferred_for_ranking = 1 WHERE user_id = ? AND tool = ? AND status = 'connected'",
  );
  const preferred = db.prepare(
    `SELECT tool, secret FROM connections
     WHERE user_id = ? AND preferred_for_ranking = 1 AND status = 'connected' AND tool LIKE 'ai_%'`,
  );
  const statusOf = db.prepare("SELECT status FROM connections WHERE user_id = ? AND tool = ?");
  const secretOf = db.prepare(
    "SELECT secret FROM connections WHERE user_id = ? AND tool = ? AND status = 'connected'",
  );
  const expire = db.prepare(
    "UPDATE connections SET status = 'expired', preferred_for_ranking = 0, last_checked_at = ? WHERE user_id = ? AND tool = ?",
  );
  const del = db.prepare("DELETE FROM connections WHERE user_id = ? AND tool = ?");

  /** Si ninguno vigente es preferido y hay proveedores de IA conectados, el más antiguo pasa a serlo. */
  function ensurePreferred(userId: string): void {
    if (hasPreferred.get(userId) !== undefined) return;
    const first = connectedAis.get(userId);
    if (first === undefined) return;
    clearPreferred.run(userId);
    markPreferred.run(userId, String(first.tool));
  }

  function saveSecret(userId: string, tool: ConnectionTool, secret: string): void {
    const now = clock.now().toISOString();
    upsert.run(ids.next(), userId, tool, cipher.encrypt(secret), secret.slice(-4), now, now);
  }

  return {
    saveSecret,
    saveAiKey(userId, provider, apiKey) {
      transaction(db, () => {
        saveSecret(userId, aiTool(provider), apiKey);
        ensurePreferred(userId);
      });
    },
    list(userId) {
      return all.all(userId).map((r) => ({
        tool: String(r.tool) as ConnectionTool,
        status: String(r.status) as ConnectionStatus,
        hint: r.secret_hint === null ? null : String(r.secret_hint),
        preferred: Number(r.preferred_for_ranking) === 1,
        connectedAt: String(r.connected_at),
      }));
    },
    setPreferred(userId, provider) {
      if (statusOf.get(userId, aiTool(provider))?.status !== "connected") return false;
      transaction(db, () => {
        clearPreferred.run(userId);
        markPreferred.run(userId, aiTool(provider));
      });
      return true;
    },
    preferredAi(userId) {
      const r = preferred.get(userId);
      if (r === undefined) return undefined;
      const provider = String(r.tool).replace(/^ai_/, "") as AiProvider;
      return { provider, apiKey: cipher.decryptText(r.secret as Uint8Array) };
    },
    status(userId, tool) {
      const r = statusOf.get(userId, tool);
      return r === undefined ? undefined : (String(r.status) as ConnectionStatus);
    },
    secretFor(userId, tool) {
      const r = secretOf.get(userId, tool);
      return r === undefined ? undefined : cipher.decryptText(r.secret as Uint8Array);
    },
    markExpired(userId, tool) {
      expire.run(clock.now().toISOString(), userId, tool);
    },
    remove(userId, tool) {
      transaction(db, () => {
        del.run(userId, tool);
        ensurePreferred(userId);
      });
    },
  };
}

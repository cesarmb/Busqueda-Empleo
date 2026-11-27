// Conexiones por usuario con secretos cifrados (FR-026, FR-028). Por ahora lo que usa el ranking; la Historia 5
// agrega Google Sheets, Apify, desconectar y la pantalla Conectar.
import type { Cipher } from "../../adapters/crypto.js";
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { AiProvider } from "../../domain/ranking-provider.js";
import { type Database, transaction } from "../db.js";

export type ConnectionTool = "google_sheets" | "apify" | "ai_anthropic" | "ai_openai" | "ai_gemini";
export type ConnectionStatus = "connected" | "expired" | "revoked";

export interface ConnectionsRepo {
  saveAiKey(
    userId: string,
    provider: AiProvider,
    apiKey: string,
    opts: { readonly preferred: boolean },
  ): void;
  /** Token de Apify del usuario para LinkedIn e Indeed (la Historia 5 lo valida antes de guardarlo). */
  saveApifyToken(userId: string, token: string): void;
  /** Proveedor elegido para el ranking, solo si su conexión está vigente (FR-017e1). */
  preferredAi(userId: string): { readonly provider: AiProvider; readonly apiKey: string } | undefined;
  status(userId: string, tool: ConnectionTool): ConnectionStatus | undefined;
  /** Secreto descifrado de una conexión vigente; undefined si no existe o caducó. */
  secretFor(userId: string, tool: ConnectionTool): string | undefined;
  /** FR-029: la llave dejó de funcionar; el usuario debe reconectarla. */
  markExpired(userId: string, tool: ConnectionTool): void;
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
  const clearPreferred = db.prepare("UPDATE connections SET preferred_for_ranking = 0 WHERE user_id = ?");
  const upsert = db.prepare(
    `INSERT INTO connections (id, user_id, tool, status, secret, secret_hint, preferred_for_ranking, connected_at, last_checked_at)
     VALUES (?, ?, ?, 'connected', ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, tool) DO UPDATE SET status = 'connected', secret = excluded.secret,
       secret_hint = excluded.secret_hint, preferred_for_ranking = excluded.preferred_for_ranking,
       connected_at = excluded.connected_at, last_checked_at = excluded.last_checked_at`,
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
    "UPDATE connections SET status = 'expired', last_checked_at = ? WHERE user_id = ? AND tool = ?",
  );

  return {
    saveApifyToken(userId, token) {
      const now = clock.now().toISOString();
      upsert.run(ids.next(), userId, "apify", cipher.encrypt(token), token.slice(-4), 0, now, now);
    },
    saveAiKey(userId, provider, apiKey, opts) {
      transaction(db, () => {
        const now = clock.now().toISOString();
        if (opts.preferred) clearPreferred.run(userId);
        upsert.run(
          ids.next(),
          userId,
          aiTool(provider),
          cipher.encrypt(apiKey),
          apiKey.slice(-4),
          opts.preferred ? 1 : 0,
          now,
          now,
        );
      });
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
  };
}

import { createHash } from "node:crypto";
import type { Clock, RandomSource } from "../domain/ports.js";
import type { Database } from "../storage/db.js";
import { createSessionsRepo } from "../storage/repositories/sessions.js";
import type { UsersRepo } from "../storage/repositories/users.js";
import type { SessionContext } from "./router.js";

export const SESSION_COOKIE = "sid";
/** FR-006: 30 minutos sin actividad. */
export const IDLE_TIMEOUT_MS = 30 * 60_000;

export interface SessionStore {
  create(userId: string): { readonly setCookie: string; readonly csrfToken: string };
  resolve(cookieValue: string): SessionContext | null;
  destroy(cookieValue: string): string;
  destroyAllForUser(userId: string): void;
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function token(random: RandomSource): string {
  return Buffer.from(random.bytes(32)).toString("base64url");
}

export function createSessionStore(deps: {
  readonly db: Database;
  readonly clock: Clock;
  readonly random: RandomSource;
  readonly users: UsersRepo;
  readonly secureCookies: boolean;
}): SessionStore {
  const repo = createSessionsRepo(deps.db);
  const attrs = `HttpOnly; SameSite=Lax; Path=/${deps.secureCookies ? "; Secure" : ""}`;

  return {
    create(userId) {
      const value = token(deps.random);
      const csrfToken = token(deps.random);
      const now = deps.clock.now().toISOString();
      repo.insert({ idHash: hash(value), userId, csrfToken, createdAt: now, lastSeenAt: now });
      return { setCookie: `${SESSION_COOKIE}=${value}; ${attrs}`, csrfToken };
    },
    resolve(cookieValue) {
      if (cookieValue === "") return null;
      const idHash = hash(cookieValue);
      const row = repo.find(idHash);
      if (row === undefined) return null;
      const now = deps.clock.now();
      if (now.getTime() - Date.parse(row.lastSeenAt) > IDLE_TIMEOUT_MS) {
        repo.delete(idHash);
        return null;
      }
      const user = deps.users.findById(row.userId);
      if (user === undefined || user.status !== "active") {
        repo.deleteForUser(row.userId);
        return null;
      }
      repo.touch(idHash, now.toISOString());
      return {
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
        sections: deps.users.sections(user.id),
        csrfToken: row.csrfToken,
      };
    },
    destroy(cookieValue) {
      if (cookieValue !== "") repo.delete(hash(cookieValue));
      return `${SESSION_COOKIE}=; ${attrs}; Max-Age=0`;
    },
    destroyAllForUser(userId) {
      repo.deleteForUser(userId);
    },
  };
}

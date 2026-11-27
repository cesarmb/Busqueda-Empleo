import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { PortalId } from "../../domain/vacancy.js";
import type { Database } from "../db.js";

export interface HealthRepo {
  /** Un evento por portal en cada búsqueda (FR-030a). */
  record(portalId: PortalId, ok: boolean, errorMessage: string | null): void;
}

export function createHealthRepo(db: Database, clock: Clock, ids: IdGenerator): HealthRepo {
  const insert = db.prepare(
    "INSERT INTO portal_health_events (id, portal_id, occurred_at, ok, error_message) VALUES (?, ?, ?, ?, ?)",
  );
  return {
    record(portalId, ok, errorMessage) {
      insert.run(ids.next(), portalId, clock.now().toISOString(), ok ? 1 : 0, ok ? null : errorMessage);
    },
  };
}

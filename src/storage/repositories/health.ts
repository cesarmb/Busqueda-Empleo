import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { PortalId } from "../../domain/vacancy.js";
import type { Database } from "../db.js";

export interface HealthRepo {
  /** Un evento por portal en cada búsqueda (FR-030a). */
  record(portalId: PortalId, ok: boolean, errorMessage: string | null): void;
  /** Portales "con fallas": sus 3 consultas más recientes fallaron (data-model.md, FR-030c). */
  failing(): Set<PortalId>;
}

export const FAILING_STREAK = 3;

export function createHealthRepo(db: Database, clock: Clock, ids: IdGenerator): HealthRepo {
  const insert = db.prepare(
    "INSERT INTO portal_health_events (id, portal_id, occurred_at, ok, error_message) VALUES (?, ?, ?, ?, ?)",
  );
  const recent = db.prepare(
    `SELECT portal_id, ok FROM (
       SELECT portal_id, ok, ROW_NUMBER() OVER (PARTITION BY portal_id ORDER BY occurred_at DESC, rowid DESC) AS n
       FROM portal_health_events) WHERE n <= ?`,
  );
  return {
    failing() {
      const stats = new Map<PortalId, { total: number; failed: number }>();
      for (const r of recent.all(FAILING_STREAK)) {
        const id = String(r.portal_id) as PortalId;
        const s = stats.get(id) ?? { total: 0, failed: 0 };
        stats.set(id, { total: s.total + 1, failed: s.failed + (Number(r.ok) === 0 ? 1 : 0) });
      }
      return new Set(
        [...stats]
          .filter(([, s]) => s.total === FAILING_STREAK && s.failed === FAILING_STREAK)
          .map(([id]) => id),
      );
    },
    record(portalId, ok, errorMessage) {
      insert.run(ids.next(), portalId, clock.now().toISOString(), ok ? 1 : 0, ok ? null : errorMessage);
    },
  };
}

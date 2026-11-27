import {
  FAILING_STREAK,
  HEALTH_WINDOW_DAYS,
  type HealthEvent,
  isFailing,
  type PortalHealth,
  summarizeHealth,
} from "../../domain/portal-health.js";
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { PortalId } from "../../domain/vacancy.js";
import type { Database } from "../db.js";

export interface HealthRepo {
  /** Un evento por portal en cada búsqueda (FR-030a). */
  record(portalId: PortalId, ok: boolean, errorMessage: string | null): void;
  /** Portales "con fallas": sus 3 consultas más recientes fallaron (data-model.md, FR-030c). */
  failing(): Set<PortalId>;
  /** Panel de salud de los últimos 7 días por portal (FR-030a); sin eventos, el portal no aparece. */
  summary(): Map<PortalId, PortalHealth>;
}

const DAY_MS = 86_400_000;

function toEvent(r: Record<string, unknown>): HealthEvent {
  return {
    occurredAt: String(r.occurred_at),
    ok: Number(r.ok) === 1,
    errorMessage: r.error_message === null ? null : String(r.error_message),
  };
}

function group(rows: readonly Record<string, unknown>[]): Map<PortalId, HealthEvent[]> {
  const byPortal = new Map<PortalId, HealthEvent[]>();
  for (const r of rows) {
    const id = String(r.portal_id) as PortalId;
    byPortal.set(id, [...(byPortal.get(id) ?? []), toEvent(r)]);
  }
  return byPortal;
}

export function createHealthRepo(db: Database, clock: Clock, ids: IdGenerator): HealthRepo {
  const insert = db.prepare(
    "INSERT INTO portal_health_events (id, portal_id, occurred_at, ok, error_message) VALUES (?, ?, ?, ?, ?)",
  );
  const recent = db.prepare(
    `SELECT portal_id, occurred_at, ok, error_message FROM (
       SELECT portal_id, occurred_at, ok, error_message,
         ROW_NUMBER() OVER (PARTITION BY portal_id ORDER BY occurred_at DESC, rowid DESC) AS n
       FROM portal_health_events) WHERE n <= ?`,
  );
  const since = db.prepare(
    "SELECT portal_id, occurred_at, ok, error_message FROM portal_health_events WHERE occurred_at >= ?",
  );
  const latest = () => group(recent.all(FAILING_STREAK));

  return {
    failing() {
      return new Set([...latest()].filter(([, events]) => isFailing(events)).map(([id]) => id));
    },
    summary() {
      const from = new Date(clock.now().getTime() - HEALTH_WINDOW_DAYS * DAY_MS).toISOString();
      const window = group(since.all(from));
      const last = latest();
      return new Map(
        [...last.keys()].map((id) => [id, summarizeHealth(window.get(id) ?? [], last.get(id) ?? [])]),
      );
    },
    record(portalId, ok, errorMessage) {
      insert.run(ids.next(), portalId, clock.now().toISOString(), ok ? 1 : 0, ok ? null : errorMessage);
    },
  };
}

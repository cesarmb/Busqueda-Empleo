import type { Clock, IdGenerator } from "../../domain/ports.js";
import { redact } from "../../logging.js";
import type { Database } from "../db.js";

export type AuditAction =
  | "user_created"
  | "user_deactivated"
  | "user_reactivated"
  | "user_erased"
  | "sections_changed"
  | "role_changed"
  | "portal_activated"
  | "portal_deactivated"
  | "cv_consent_granted"
  | "cv_consent_revoked"
  // 003: acciones del estudio visibles para terceros (FR-009).
  | "studio_post_scheduled"
  | "studio_post_rescheduled"
  | "studio_post_unscheduled"
  | "studio_comment_published";

export interface AuditEntry {
  readonly id: string;
  readonly occurredAt: string;
  readonly actorUserId: string | null;
  readonly action: AuditAction;
  readonly target: string;
  readonly details: Record<string, unknown>;
}

export interface AuditRepo {
  record(entry: {
    readonly actorUserId: string | null;
    readonly action: AuditAction;
    readonly target: string;
    readonly details?: Record<string, unknown>;
  }): void;
  list(limit?: number): AuditEntry[];
}

export function createAuditRepo(db: Database, clock: Clock, ids: IdGenerator): AuditRepo {
  const insert = db.prepare(
    "INSERT INTO audit_log (id, occurred_at, actor_user_id, action, target, details) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const select = db.prepare(
    "SELECT id, occurred_at, actor_user_id, action, target, details FROM audit_log ORDER BY occurred_at DESC, rowid DESC LIMIT ?",
  );
  return {
    record(entry) {
      insert.run(
        ids.next(),
        clock.now().toISOString(),
        entry.actorUserId,
        entry.action,
        entry.target,
        JSON.stringify(redact(entry.details ?? {})),
      );
    },
    list(limit = 100) {
      return select.all(limit).map((r) => ({
        id: String(r.id),
        occurredAt: String(r.occurred_at),
        actorUserId: r.actor_user_id === null ? null : String(r.actor_user_id),
        action: String(r.action) as AuditAction,
        target: String(r.target),
        details: JSON.parse(String(r.details)) as Record<string, unknown>,
      }));
    },
  };
}

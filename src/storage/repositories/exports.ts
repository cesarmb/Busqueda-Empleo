import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { Database } from "../db.js";

export interface ExportRecord {
  readonly id: string;
  readonly kind: "xlsx" | "google_sheets";
  readonly sheetUrl: string | null;
  readonly createdAt: string;
}

/** Registro de exportaciones; cada exportación a Sheets es una hoja nueva (FR-020). */
export interface ExportsRepo {
  record(searchJobId: string, userId: string, kind: ExportRecord["kind"], sheetUrl: string | null): void;
  list(searchJobId: string): ExportRecord[];
}

export function createExportsRepo(db: Database, clock: Clock, ids: IdGenerator): ExportsRepo {
  const insert = db.prepare(
    "INSERT INTO exports (id, search_job_id, user_id, kind, sheet_url, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const select = db.prepare(
    "SELECT id, kind, sheet_url, created_at FROM exports WHERE search_job_id = ? ORDER BY created_at, rowid",
  );
  return {
    record(searchJobId, userId, kind, sheetUrl) {
      insert.run(ids.next(), searchJobId, userId, kind, sheetUrl, clock.now().toISOString());
    },
    list(searchJobId) {
      return select.all(searchJobId).map((r) => ({
        id: String(r.id),
        kind: String(r.kind) as ExportRecord["kind"],
        sheetUrl: r.sheet_url === null ? null : String(r.sheet_url),
        createdAt: String(r.created_at),
      }));
    },
  };
}

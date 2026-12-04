import { isPortalId, type PortalId } from "../../domain/vacancy.js";
import { type Database, transaction } from "../db.js";

export interface PortalInfo {
  readonly id: PortalId;
  readonly name: string;
  readonly active: boolean;
  readonly requiresConnection: "apify" | null;
}

export interface PortalsRepo {
  list(): PortalInfo[];
  isActive(id: PortalId): boolean;
  /** Portales que el usuario marcó en Portales (FR-023). */
  selectionFor(userId: string): PortalId[];
  setSelection(userId: string, portals: readonly PortalId[]): void;
  /**
   * Activa o desactiva un portal del catálogo (FR-030). Desactivarlo lo quita de la selección de todos, así
   * que al reactivarlo no queda marcado para nadie; su historial de salud se conserva.
   */
  setActive(id: PortalId, active: boolean): void;
}

const ORDER =
  "CASE id WHEN 'occ' THEN 1 WHEN 'hireline' THEN 2 WHEN 'indeed' THEN 3 WHEN 'michael_page' THEN 4 WHEN 'computrabajo' THEN 5 WHEN 'linkedin' THEN 6 ELSE 7 END";

export function createPortalsRepo(db: Database): PortalsRepo {
  const all = db.prepare(`SELECT id, name, active, requires_connection FROM portals ORDER BY ${ORDER}`);
  const active = db.prepare("SELECT active FROM portals WHERE id = ?");
  const selection = db.prepare(
    `SELECT portal_id AS id FROM user_portal_selection WHERE user_id = ? ORDER BY CASE portal_id WHEN 'occ' THEN 1 WHEN 'hireline' THEN 2 WHEN 'indeed' THEN 3 WHEN 'michael_page' THEN 4 WHEN 'computrabajo' THEN 5 WHEN 'linkedin' THEN 6 ELSE 7 END`,
  );
  const clear = db.prepare("DELETE FROM user_portal_selection WHERE user_id = ?");
  const add = db.prepare("INSERT INTO user_portal_selection (user_id, portal_id) VALUES (?, ?)");

  return {
    list() {
      return all.all().map((r) => ({
        id: String(r.id) as PortalId,
        name: String(r.name),
        active: Number(r.active) === 1,
        requiresConnection: r.requires_connection === null ? null : "apify",
      }));
    },
    isActive(id) {
      return Number(active.get(id)?.active ?? 0) === 1;
    },
    selectionFor(userId) {
      return selection
        .all(userId)
        .map((r) => String(r.id))
        .filter(isPortalId);
    },
    setActive(id, isActive) {
      transaction(db, () => {
        db.prepare("UPDATE portals SET active = ? WHERE id = ?").run(isActive ? 1 : 0, id);
        if (!isActive) db.prepare("DELETE FROM user_portal_selection WHERE portal_id = ?").run(id);
      });
    },
    setSelection(userId, portals) {
      transaction(db, () => {
        clear.run(userId);
        for (const p of new Set(portals)) add.run(userId, p);
      });
    },
  };
}

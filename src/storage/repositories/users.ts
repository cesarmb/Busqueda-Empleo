import { ERASED_NAME } from "../../domain/erase-user.js";
import { ALL_SECTIONS, adjustSectionsForRole, type Role, type Section } from "../../domain/permissions.js";
import type { Clock, IdGenerator } from "../../domain/ports.js";
import { type NewUser, normalizeEmail, type UserStatus, type UserSummary } from "../../domain/users.js";
import { type Database, transaction } from "../db.js";

export interface User {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: Role;
  readonly status: UserStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deactivatedAt: string | null;
}

export interface UsersRepo {
  create(input: NewUser): User;
  findById(id: string): User | undefined;
  findByEmail(email: string): User | undefined;
  list(): User[];
  summaries(): UserSummary[];
  setStatus(id: string, status: UserStatus): void;
  setRole(id: string, role: Role): void;
  sections(id: string): Section[];
  setSections(id: string, sections: readonly Section[]): void;
  /** Borra los datos personales y deja la cuenta como eliminada (FR-033a); conserva la auditoría. */
  wipe(id: string, erasedEmail: string): void;
}

/** Tablas con datos personales que se borran en la eliminación definitiva. */
const PERSONAL_TABLES = [
  "cvs",
  "cv_consents",
  "exports",
  "search_jobs",
  "user_portal_selection",
  "connections",
  "sessions",
  "oauth_states",
  "user_sections",
  "studio_voices",
  "studio_stories",
  "studio_weeks",
  "studio_drafts",
  // 006: el perfil pegado y su reseña.
  "studio_profiles",
  "studio_profile_reviews",
] as const;

type Row = Record<string, unknown>;

function toUser(r: Row): User {
  return {
    id: String(r.id),
    email: String(r.email),
    name: String(r.name),
    role: String(r.role) as Role,
    status: String(r.status) as UserStatus,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    deactivatedAt: r.deactivated_at === null ? null : String(r.deactivated_at),
  };
}

const COLUMNS = "id, email, name, role, status, created_at, updated_at, deactivated_at";

export function createUsersRepo(db: Database, clock: Clock, ids: IdGenerator): UsersRepo {
  const byId = db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ?`);
  const selectAllActivePortals = db.prepare(
    // 005: Google Empleos gasta Apify y no se elige de inicio (selected_by_default = 0).
    "INSERT INTO user_portal_selection (user_id, portal_id) SELECT ?, id FROM portals WHERE active = 1 AND selected_by_default = 1",
  );
  const byEmail = db.prepare(`SELECT ${COLUMNS} FROM users WHERE email = ?`);
  const all = db.prepare(`SELECT ${COLUMNS} FROM users ORDER BY created_at, rowid`);
  const insertUser = db.prepare(
    "INSERT INTO users (id, email, name, role, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)",
  );
  const deleteSections = db.prepare("DELETE FROM user_sections WHERE user_id = ?");
  const insertSection = db.prepare("INSERT INTO user_sections (user_id, section) VALUES (?, ?)");
  const selectSections = db.prepare("SELECT section FROM user_sections WHERE user_id = ?");

  function replaceSections(id: string, sections: readonly Section[]): void {
    deleteSections.run(id);
    for (const s of new Set(sections)) insertSection.run(id, s);
  }

  return {
    create(input) {
      const email = normalizeEmail(input.email);
      if (byEmail.get(email) !== undefined) {
        throw new Error("Ya existe un usuario con ese correo");
      }
      const id = ids.next();
      const now = clock.now().toISOString();
      transaction(db, () => {
        insertUser.run(id, email, input.name, input.role, now, now);
        replaceSections(id, adjustSectionsForRole(input.role));
        // Un usuario nuevo empieza con todos los portales activos seleccionados (T099).
        selectAllActivePortals.run(id);
      });
      const created = byId.get(id);
      if (created === undefined) throw new Error("No se pudo crear el usuario");
      return toUser(created);
    },
    findById(id) {
      const r = byId.get(id);
      return r === undefined ? undefined : toUser(r);
    },
    findByEmail(email) {
      const r = byEmail.get(normalizeEmail(email));
      return r === undefined ? undefined : toUser(r);
    },
    list() {
      return all.all().map(toUser);
    },
    summaries() {
      return all.all().map((r) => {
        const u = toUser(r);
        return { id: u.id, role: u.role, status: u.status };
      });
    },
    setStatus(id, status) {
      const now = clock.now().toISOString();
      db.prepare(
        `UPDATE users SET status = ?, updated_at = ?,
           deactivated_at = CASE WHEN ? = 'deactivated' THEN ? WHEN ? = 'active' THEN NULL ELSE deactivated_at END,
           erased_at = CASE WHEN ? = 'erased' THEN ? ELSE erased_at END
         WHERE id = ?`,
      ).run(status, now, status, now, status, status, now, id);
    },
    setRole(id, role) {
      db.prepare("UPDATE users SET role = ?, updated_at = ? WHERE id = ?").run(
        role,
        clock.now().toISOString(),
        id,
      );
    },
    sections(id) {
      const set = new Set(selectSections.all(id).map((r) => String(r.section)));
      return ALL_SECTIONS.filter((s) => set.has(s));
    },
    setSections(id, sections) {
      transaction(db, () => {
        replaceSections(id, sections);
        db.prepare("UPDATE users SET updated_at = ? WHERE id = ?").run(clock.now().toISOString(), id);
      });
    },
    wipe(id, erasedEmail) {
      const now = clock.now().toISOString();
      transaction(db, () => {
        db.prepare(
          "DELETE FROM vacancies WHERE search_job_id IN (SELECT id FROM search_jobs WHERE user_id = ?)",
        ).run(id);
        for (const table of PERSONAL_TABLES) db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(id);
        db.prepare(
          "UPDATE users SET name = ?, email = ?, status = 'erased', erased_at = ?, updated_at = ? WHERE id = ?",
        ).run(ERASED_NAME, erasedEmail, now, now, id);
      });
    },
  };
}

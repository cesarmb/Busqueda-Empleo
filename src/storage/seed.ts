import { adjustSectionsForRole } from "../domain/permissions.js";
import type { UsersRepo } from "./repositories/users.js";

/** Garantiza que el correo de SEED_ADMIN_EMAIL sea un administrador activo con todas sus secciones. */
export function seedAdmin(users: UsersRepo, email: string): void {
  const existing = users.findByEmail(email);
  if (existing === undefined) {
    users.create({ email, name: "Administrador", role: "admin" });
    return;
  }
  if (existing.status === "erased") {
    throw new Error("El correo del administrador sembrado pertenece a una cuenta eliminada");
  }
  if (existing.role !== "admin") users.setRole(existing.id, "admin");
  if (existing.status !== "active") users.setStatus(existing.id, "active");
  users.setSections(existing.id, adjustSectionsForRole("admin"));
}

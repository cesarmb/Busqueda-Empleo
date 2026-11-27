import type { Role } from "./permissions.js";

export type UserStatus = "active" | "deactivated" | "erased";

export interface NewUser {
  readonly email: string;
  readonly name: string;
  readonly role: Role;
}

export type Validation<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateNewUser(input: {
  readonly email: string;
  readonly name: string;
  readonly role: string;
}): Validation<NewUser> {
  const email = normalizeEmail(input.email);
  if (email === "") return { ok: false, error: "El correo es obligatorio" };
  if (!EMAIL.test(email)) return { ok: false, error: "El correo no tiene un formato válido" };
  const name = input.name.trim();
  if (name.length < 1 || name.length > 100) {
    return { ok: false, error: "El nombre debe tener de 1 a 100 caracteres" };
  }
  if (input.role !== "user" && input.role !== "admin") {
    return { ok: false, error: "El rol debe ser usuario o administrador" };
  }
  return { ok: true, value: { email, name, role: input.role } };
}

const TRANSITIONS: Readonly<Record<UserStatus, readonly UserStatus[]>> = {
  active: ["deactivated", "erased"],
  deactivated: ["active", "erased"],
  erased: [],
};

export function canTransition(from: UserStatus, to: UserStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export interface UserSummary {
  readonly id: string;
  readonly role: Role;
  readonly status: UserStatus;
}

/** FR-034: ¿el cambio dejaría el sitio sin ningún administrador activo? */
export function wouldLeaveNoActiveAdmin(
  users: readonly UserSummary[],
  change: { readonly id: string; readonly role?: Role; readonly status?: UserStatus },
): boolean {
  const after = users.map((u) =>
    u.id === change.id ? { ...u, role: change.role ?? u.role, status: change.status ?? u.status } : u,
  );
  return !after.some((u) => u.role === "admin" && u.status === "active");
}

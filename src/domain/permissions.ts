export type Role = "user" | "admin";

export type Section =
  | "home"
  | "search"
  | "portals"
  | "connect"
  | "linkedin"
  | "admin_portals"
  | "admin_users";

/** Orden del menú lateral. */
export const ALL_SECTIONS: readonly Section[] = [
  "home",
  "search",
  "portals",
  "connect",
  "linkedin",
  "admin_portals",
  "admin_users",
];

const USER_MAX: readonly Section[] = ["home", "search", "portals", "connect", "linkedin"];

/** FR-032a: el rol fija el máximo de secciones posibles. */
export function maxSections(role: Role): Section[] {
  return [...(role === "admin" ? ALL_SECTIONS : USER_MAX)];
}

export type SectionsValidation =
  | { readonly ok: true; readonly sections: Section[] }
  | { readonly ok: false; readonly notAllowed: Section[] };

/** Valida secciones pedidas contra el máximo del rol y las devuelve en orden del menú. */
export function validateSections(role: Role, requested: readonly Section[]): SectionsValidation {
  const max = maxSections(role);
  const notAllowed = [...new Set(requested.filter((s) => !max.includes(s)))];
  if (notAllowed.length > 0) {
    return { ok: false, notAllowed };
  }
  const wanted = new Set(requested);
  // FR-032c: un administrador siempre conserva Administrar usuarios.
  if (role === "admin") wanted.add("admin_users");
  return { ok: true, sections: ALL_SECTIONS.filter((s) => wanted.has(s)) };
}

/** FR-032b: al dar de alta o cambiar de rol, las secciones son el máximo del rol. */
export function adjustSectionsForRole(role: Role): Section[] {
  return maxSections(role);
}

export function isSection(value: string): value is Section {
  return (ALL_SECTIONS as readonly string[]).includes(value);
}

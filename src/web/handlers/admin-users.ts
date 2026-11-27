// Administrar usuarios (FR-031 a FR-035): altas, secciones, rol, baja, reactivación y eliminación definitiva.
import { adjustSectionsForRole, isSection, type Role, validateSections } from "../../domain/permissions.js";
import {
  canTransition,
  normalizeEmail,
  type UserStatus,
  validateNewUser,
  wouldLeaveNoActiveAdmin,
} from "../../domain/users.js";
import type { AuditAction, AuditRepo } from "../../storage/repositories/audit.js";
import type { User, UsersRepo } from "../../storage/repositories/users.js";
import { type AppResponse, type AuthedRouteContext, type Router, redirect } from "../router.js";
import { ADMIN_NOTICES, adminUsersPage, eraseConfirmPage, type NewUserValues } from "../views/admin-users.js";
import { SECTION_LINKS } from "../views/layout.js";
import { htmlResponse } from "./auth.js";

/** Tras un POST se redirige con 303 para que recargar no repita la acción. */
function seeOther(location: string): AppResponse {
  return { status: 303, headers: { location }, body: "" };
}

const LAST_ADMIN =
  "No se puede: es el último administrador activo y el sitio se quedaría sin quien lo administre.";

export function registerAdminUsersRoutes(
  router: Router,
  deps: {
    readonly users: UsersRepo;
    readonly audit: AuditRepo;
    /** Cierra todas las sesiones abiertas de la persona. */
    readonly closeSessions: (userId: string) => void;
    /** Cancela sus búsquedas en espera o en curso. */
    readonly cancelSearches: (userId: string) => void;
    /** Borra definitivamente sus datos personales (FR-033a). */
    readonly erase: (userId: string) => Promise<void>;
  },
): void {
  const list = (
    ctx: AuthedRouteContext,
    status: number,
    extra: { error?: string; values?: NewUserValues } = {},
  ) => {
    const notice = ADMIN_NOTICES[ctx.req.url.searchParams.get("aviso") ?? ""];
    const rows = deps.users.list().map((user) => ({ user, sections: deps.users.sections(user.id) }));
    return htmlResponse(
      status,
      adminUsersPage({ session: ctx.session, rows, ...extra, ...(notice === undefined ? {} : { notice }) }),
    );
  };

  const audit = (
    ctx: AuthedRouteContext,
    action: AuditAction,
    target: string,
    details?: Record<string, unknown>,
  ) =>
    deps.audit.record({
      actorUserId: ctx.session.user.id,
      action,
      target,
      ...(details === undefined ? {} : { details }),
    });

  /** Gana el último guardado; si alguien más cambió a la persona desde que se abrió la página, se avisa. */
  const done = (ctx: AuthedRouteContext, before: User): AppResponse => {
    const seen = ctx.req.form.get("version");
    return seeOther(
      seen !== null && seen !== before.updatedAt ? "/admin/users?aviso=cambio" : "/admin/users",
    );
  };

  const leavesNoAdmin = (change: { id: string; role?: Role; status?: UserStatus }) =>
    wouldLeaveNoActiveAdmin(deps.users.summaries(), change);

  /** Ejecuta la acción sobre la persona `:id`, o responde 404 si no existe. */
  const withUser =
    (action: (ctx: AuthedRouteContext, user: User) => AppResponse | Promise<AppResponse>) =>
    (ctx: AuthedRouteContext) => {
      const user = deps.users.findById(ctx.params.id ?? "");
      return user === undefined
        ? htmlResponse(404, "<p>No encontramos a esa persona.</p>")
        : action(ctx, user);
    };

  router.get("/admin/users", "admin_users", (ctx) => list(ctx, 200));

  router.post("/admin/users", "admin_users", (ctx) => {
    const values = {
      email: ctx.req.form.get("email") ?? "",
      name: ctx.req.form.get("name") ?? "",
      role: ctx.req.form.get("role") ?? "",
    };
    const valid = validateNewUser(values);
    if (!valid.ok) return list(ctx, 422, { error: valid.error, values });
    if (deps.users.findByEmail(valid.value.email) !== undefined) {
      return list(ctx, 409, { error: "Ya existe un usuario con ese correo.", values });
    }
    const user = deps.users.create(valid.value);
    audit(ctx, "user_created", user.id, { role: user.role });
    return seeOther("/admin/users");
  });

  router.post(
    "/admin/users/:id/sections",
    "admin_users",
    withUser((ctx, user) => {
      const requested = ctx.req.form.getAll("sections");
      const known = requested.filter(isSection);
      const result = validateSections(user.role, known);
      if (!result.ok || known.length !== requested.length) {
        const names = result.ok ? [] : result.notAllowed.map((s) => SECTION_LINKS[s].label);
        return list(ctx, 422, {
          error: `El rol ${user.role === "admin" ? "administrador" : "usuario"} no permite esas secciones${
            names.length > 0 ? `: ${names.join(", ")}` : ""
          }.`,
        });
      }
      deps.users.setSections(user.id, result.sections);
      audit(ctx, "sections_changed", user.id, { sections: result.sections });
      return done(ctx, user);
    }),
  );

  router.post(
    "/admin/users/:id/role",
    "admin_users",
    withUser((ctx, user) => {
      const role = ctx.req.form.get("role") ?? "";
      if (role !== "user" && role !== "admin")
        return list(ctx, 422, { error: "El rol debe ser usuario o administrador." });
      if (leavesNoAdmin({ id: user.id, role })) return list(ctx, 422, { error: LAST_ADMIN });
      if (role !== user.role) {
        deps.users.setRole(user.id, role);
        deps.users.setSections(user.id, adjustSectionsForRole(role));
        audit(ctx, "role_changed", user.id, { from: user.role, to: role });
      }
      return done(ctx, user);
    }),
  );

  router.post(
    "/admin/users/:id/deactivate",
    "admin_users",
    withUser((ctx, user) => {
      if (!canTransition(user.status, "deactivated")) {
        return list(ctx, 422, { error: "Esa cuenta no se puede dar de baja." });
      }
      if (leavesNoAdmin({ id: user.id, status: "deactivated" })) return list(ctx, 422, { error: LAST_ADMIN });
      deps.users.setStatus(user.id, "deactivated");
      deps.closeSessions(user.id);
      deps.cancelSearches(user.id);
      audit(ctx, "user_deactivated", user.id);
      return done(ctx, user);
    }),
  );

  router.post(
    "/admin/users/:id/reactivate",
    "admin_users",
    withUser((ctx, user) => {
      if (user.status === "erased") {
        return list(ctx, 422, {
          error:
            "Una cuenta eliminada definitivamente no se puede reactivar; si la persona vuelve, dala de alta como cuenta nueva.",
        });
      }
      if (canTransition(user.status, "active")) {
        deps.users.setStatus(user.id, "active");
        audit(ctx, "user_reactivated", user.id);
      }
      return done(ctx, user);
    }),
  );

  router.get(
    "/admin/users/:id/erase",
    "admin_users",
    withUser((ctx, user) =>
      user.status === "erased"
        ? redirect("/admin/users")
        : htmlResponse(200, eraseConfirmPage({ session: ctx.session, user })),
    ),
  );

  router.post(
    "/admin/users/:id/erase",
    "admin_users",
    withUser(async (ctx, user) => {
      if (!canTransition(user.status, "erased"))
        return list(ctx, 422, { error: "Esa cuenta ya fue eliminada." });
      if (leavesNoAdmin({ id: user.id, status: "erased" })) return list(ctx, 422, { error: LAST_ADMIN });
      if (normalizeEmail(ctx.req.form.get("confirm") ?? "") !== user.email) {
        return htmlResponse(
          422,
          eraseConfirmPage({ session: ctx.session, user, error: "El correo no coincide; no se borró nada." }),
        );
      }
      await deps.erase(user.id);
      audit(ctx, "user_erased", user.id);
      return seeOther("/admin/users");
    }),
  );
}

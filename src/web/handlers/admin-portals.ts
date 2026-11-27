// Administrar portales (FR-030 a FR-030c, FR-035).
import { isPortalId } from "../../domain/vacancy.js";
import type { AuditRepo } from "../../storage/repositories/audit.js";
import type { HealthRepo } from "../../storage/repositories/health.js";
import type { PortalsRepo } from "../../storage/repositories/portals.js";
import type { Router } from "../router.js";
import { adminPortalsPage } from "../views/admin-portals.js";
import { htmlResponse } from "./auth.js";

export function registerAdminPortalsRoutes(
  router: Router,
  deps: {
    readonly portals: PortalsRepo;
    readonly health: HealthRepo;
    readonly audit: AuditRepo;
  },
): void {
  router.get("/admin/portals", "admin_portals", (ctx) => {
    const health = deps.health.summary();
    const rows = deps.portals.list().map((portal) => ({ portal, health: health.get(portal.id) }));
    return htmlResponse(200, adminPortalsPage({ session: ctx.session, rows }));
  });

  router.post("/admin/portals/:id/toggle", "admin_portals", (ctx) => {
    const id = ctx.params.id ?? "";
    const portal = isPortalId(id) ? deps.portals.list().find((p) => p.id === id) : undefined;
    if (portal === undefined) return htmlResponse(404, "<p>Ese portal no está en el catálogo.</p>");
    deps.portals.setActive(portal.id, !portal.active);
    deps.audit.record({
      actorUserId: ctx.session.user.id,
      action: portal.active ? "portal_deactivated" : "portal_activated",
      target: portal.id,
    });
    return { status: 303, headers: { location: "/admin/portals" }, body: "" };
  });
}

import { isPortalId, type PortalId } from "../../domain/vacancy.js";
import type { ConnectionsRepo } from "../../storage/repositories/connections.js";
import type { HealthRepo } from "../../storage/repositories/health.js";
import type { PortalsRepo } from "../../storage/repositories/portals.js";
import type { Router } from "../router.js";
import { type PortalRow, portalsPage } from "../views/portals.js";
import { htmlResponse } from "./auth.js";

export function registerPortalsRoutes(
  router: Router,
  deps: {
    readonly portals: PortalsRepo;
    readonly health: HealthRepo;
    readonly connections: ConnectionsRepo;
    /** Portales que no pueden usarse y su motivo (FR-024a). */
    readonly unavailable: ReadonlyMap<PortalId, string>;
  },
): void {
  /** FR-022: solo los portales activos del catálogo, con su conexión y su estado. */
  function rows(userId: string): PortalRow[] {
    const selected = new Set(deps.portals.selectionFor(userId));
    const failing = deps.health.failing();
    const apify = deps.connections.status(userId, "apify") === "connected";
    return deps.portals
      .list()
      .filter((p) => p.active)
      .map((p) => ({
        id: p.id,
        name: p.name,
        selected: selected.has(p.id),
        requiresConnection: p.requiresConnection,
        connectionActive: p.requiresConnection === "apify" ? apify : true,
        failing: failing.has(p.id),
        unavailable: deps.unavailable.get(p.id) ?? null,
      }));
  }

  router.get("/portals", "portals", (ctx) =>
    htmlResponse(
      200,
      portalsPage(ctx.session, rows(ctx.session.user.id), ctx.req.url.searchParams.get("saved") === "1"),
    ),
  );

  router.post("/portals/selection", "portals", (ctx) => {
    const userId = ctx.session.user.id;
    const allowed = new Set(
      rows(userId)
        .filter((r) => r.unavailable === null)
        .map((r) => r.id),
    );
    const selection = ctx.req.form
      .getAll("portalIds")
      .filter(isPortalId)
      .filter((id) => allowed.has(id));
    deps.portals.setSelection(userId, selection);

    if ((ctx.req.headers.get("accept") ?? "").includes("application/json")) {
      const warnings = rows(userId)
        .filter(
          (r) => r.selected && r.unavailable === null && r.requiresConnection !== null && !r.connectionActive,
        )
        .map((r) => `Conecta Apify en Conectar para que ${r.name} aporte resultados.`);
      return {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify({ selection: deps.portals.selectionFor(userId), warnings }),
      };
    }
    return { status: 303, headers: { location: "/portals?saved=1" }, body: "" };
  });
}

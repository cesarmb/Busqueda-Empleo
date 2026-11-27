// Administrar portales (FR-030 a FR-030c): catálogo cerrado y panel de salud de 7 días, sin datos de usuarios.
import { mexicoDateTime } from "../../domain/dates.js";
import { HEALTH_WINDOW_DAYS, type PortalHealth } from "../../domain/portal-health.js";
import type { PortalInfo } from "../../storage/repositories/portals.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";
import { page } from "./layout.js";

export interface AdminPortalRow {
  readonly portal: PortalInfo;
  /** undefined si el portal no tiene consultas registradas. */
  readonly health: PortalHealth | undefined;
}

const when = (iso: string | null): string => (iso === null ? "—" : mexicoDateTime(new Date(iso)));

function portalRow(session: SessionContext, row: AdminPortalRow): SafeHtml {
  const { portal, health } = row;
  return html`<tr data-portal="${portal.id}">
    <th scope="row">${portal.name}
      ${health?.failing === true ? html` <span class="tag warn">con fallas</span>` : ""}</th>
    <td>${portal.active ? "Activo" : html`<span class="tag">Inactivo</span>`}</td>
    <td class="ok">${health?.okCount ?? 0}</td>
    <td class="failed">${health?.failedCount ?? 0}</td>
    <td>${when(health?.lastOkAt ?? null)}</td>
    <td>${
      health?.lastError == null
        ? "—"
        : html`${health.lastError.message}<br><small>${when(health.lastError.at)}</small>`
    }</td>
    <td><form method="post" action="/admin/portals/${portal.id}/toggle">
      <input type="hidden" name="_csrf" value="${session.csrfToken}">
      <button type="submit">${portal.active ? "Desactivar" : "Activar"}</button>
    </form></td>
  </tr>`;
}

export function adminPortalsPage(input: {
  readonly session: SessionContext;
  readonly rows: readonly AdminPortalRow[];
}): SafeHtml {
  return page(
    "Administrar portales",
    input.session,
    html`<h1>Administrar portales</h1>
    <p>Estos son los portales que el sitio sabe consultar. Desactivar uno lo oculta a todos y lo saca de las
    búsquedas, sin borrar su historial; al reactivarlo, cada persona decide en Portales si lo usa.</p>
    <p>Salud de los últimos ${HEALTH_WINDOW_DAYS} días, en hora de México. Un portal cuyas últimas 3 consultas
    fallaron se marca "con fallas", pero no se desactiva solo.</p>
    <div class="table-scroll"><table class="admin-portals">
      <thead><tr><th>Portal</th><th>Estado</th><th>Correctas</th><th>Fallidas</th>
        <th>Última correcta</th><th>Último error</th><th></th></tr></thead>
      <tbody>${input.rows.map((row) => portalRow(input.session, row))}</tbody>
    </table></div>`,
    { current: "admin_portals" },
  );
}

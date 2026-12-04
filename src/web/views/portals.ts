import type { PortalId } from "../../domain/vacancy.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";
import { page } from "./layout.js";

const CONNECTION_NAMES = { apify: "Apify" } as const;

/** 005: qué trae un portal cuando su nombre no lo dice. */
const DESCRIPTIONS: Partial<Readonly<Record<PortalId, string>>> = {
  google_jobs: "Vacantes de JobLeads y otras bolsas que reúne Google.",
};

export interface PortalRow {
  readonly id: PortalId;
  readonly name: string;
  readonly selected: boolean;
  readonly requiresConnection: "apify" | null;
  readonly connectionActive: boolean;
  readonly failing: boolean;
  /** Motivo si el portal no puede usarse (FR-024a). */
  readonly unavailable: string | null;
}

function warning(row: PortalRow): string | null {
  if (!row.selected || row.unavailable !== null || row.requiresConnection === null || row.connectionActive) {
    return null;
  }
  return CONNECTION_NAMES[row.requiresConnection];
}

function portalItem(row: PortalRow): SafeHtml {
  const connection = row.requiresConnection === null ? null : CONNECTION_NAMES[row.requiresConnection];
  const missing = warning(row);
  return html`<li class="portal">
    <label>
      <input type="checkbox" name="portalIds" value="${row.id}" data-portal-name="${row.name}"
        ${connection === null ? "" : html`data-requires-connection="${connection}" data-connection-active="${String(row.connectionActive)}"`}
        ${row.selected && row.unavailable === null ? "checked" : ""} ${row.unavailable === null ? "" : "disabled"}>
      <strong>${row.name}</strong>
    </label>
    ${DESCRIPTIONS[row.id] === undefined ? "" : html`<span class="portal-note">${DESCRIPTIONS[row.id]}</span>`}
    ${
      connection === null
        ? ""
        : html`<span class="tag">Requiere ${connection}: ${row.connectionActive ? "conectada" : "sin conectar"}</span>`
    }
    ${row.failing ? html`<span class="tag warn">con fallas</span>` : ""}
    ${row.unavailable === null ? "" : html`<span class="tag">No disponible: ${row.unavailable}</span>`}
    <p class="alert" data-warning-for="${row.id}" ${missing === null ? "hidden" : ""}>${
      missing === null
        ? ""
        : html`Conecta ${missing} en <a href="/connect">Conectar</a> para que ${row.name} aporte resultados.`
    }</p>
  </li>`;
}

export function portalsPage(session: SessionContext, rows: readonly PortalRow[], saved: boolean): SafeHtml {
  return page(
    "Portales",
    session,
    html`<h1>Portales</h1>
    <p>Elige en qué portales buscar. La selección se guarda para tus siguientes búsquedas.</p>
    ${saved ? html`<p role="status">Selección guardada.</p>` : ""}
    <form method="post" action="/portals/selection" id="portal-list" data-csrf="${session.csrfToken}">
      <input type="hidden" name="_csrf" value="${session.csrfToken}">
      <ul class="portals">${rows.map(portalItem)}</ul>
      <button type="submit">Guardar</button>
    </form>`,
    { current: "portals", scripts: ["/static/js/client/portal-toggles.js"] },
  );
}

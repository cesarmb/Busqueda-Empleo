// Lógica pura de las casillas de Portales (Historia 4, escenario 2): sin DOM ni red.

export interface PortalToggle {
  readonly id: string;
  readonly name: string;
  /** Nombre de la conexión que requiere (p. ej. "Apify"), o null. */
  readonly requiresConnection: string | null;
  readonly connectionActive: boolean;
}

/** Aviso al marcar un portal cuya conexión no está activa; null si no hace falta. */
export function warningFor(portal: PortalToggle, checked: boolean): string | null {
  if (!checked || portal.requiresConnection === null || portal.connectionActive) return null;
  return `Conecta ${portal.requiresConnection} en Conectar para que ${portal.name} aporte resultados.`;
}

/** Cuerpo de POST /portals/selection con los portales marcados, en el orden de la página. */
export function selectionBody(checkedIds: readonly string[]): string {
  return checkedIds.map((id) => `portalIds=${encodeURIComponent(id)}`).join("&");
}

// Salud de cada portal para Administrar portales (FR-030a, FR-030c). Solo conteos y errores: sin datos de usuarios.

/** Días que abarca el panel de salud. */
export const HEALTH_WINDOW_DAYS = 7;
/** Un portal está "con fallas" cuando sus últimas consultas, en este número, fallaron todas. */
export const FAILING_STREAK = 3;

export interface HealthEvent {
  readonly occurredAt: string;
  readonly ok: boolean;
  readonly errorMessage: string | null;
}

export interface PortalHealth {
  readonly okCount: number;
  readonly failedCount: number;
  readonly lastOkAt: string | null;
  readonly lastError: { readonly message: string; readonly at: string } | null;
  readonly failing: boolean;
}

/** FR-030c: las consultas más recientes (hasta FAILING_STREAK) fallaron todas. Nunca desactiva el portal. */
export function isFailing(latest: readonly HealthEvent[]): boolean {
  return latest.length >= FAILING_STREAK && latest.every((e) => !e.ok);
}

/**
 * Resume los eventos de la ventana de 7 días; `latest` son las consultas más recientes del portal, aunque
 * caigan fuera de la ventana, para decidir si está "con fallas".
 */
export function summarizeHealth(
  window: readonly HealthEvent[],
  latest: readonly HealthEvent[],
): PortalHealth {
  const sorted = [...window].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const lastOk = sorted.findLast((e) => e.ok);
  const lastFailed = sorted.findLast((e) => !e.ok);
  return {
    okCount: sorted.filter((e) => e.ok).length,
    failedCount: sorted.filter((e) => !e.ok).length,
    lastOkAt: lastOk?.occurredAt ?? null,
    lastError:
      lastFailed === undefined
        ? null
        : { message: lastFailed.errorMessage ?? "Error sin descripción", at: lastFailed.occurredAt },
    failing: isFailing(latest),
  };
}

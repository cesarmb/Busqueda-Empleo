// Lógica pura del avance de una búsqueda: sin DOM ni red (constitución, principio I).

export const POLL_INTERVAL_MS = 3_000;

const STATUS_LABELS: Readonly<Record<string, string>> = {
  queued: "En espera",
  running: "En curso",
  done: "Terminada",
  done_with_failures: "Terminada con fallas",
  cancelled: "Cancelada",
  failed: "Fallida",
};

const TERMINAL = new Set(["done", "done_with_failures", "cancelled", "failed"]);

export interface ProgressView {
  readonly statusText: string;
  /** `time`: hora de México (HH:MM:SS) en que terminó el portal; vacía mientras sigue. */
  readonly portals: readonly {
    readonly id: string;
    /** pending, running, ok o failed: la clase de su barra. */
    readonly state: string;
    readonly text: string;
    readonly time: string;
  }[];
  /** Avance general: portales terminados (listos o con falla) de todos, y vacantes que llevan. */
  readonly search: {
    readonly done: number;
    readonly total: number;
    readonly found: number;
    readonly text: string;
  };
  /** La búsqueda terminó y el ranking sigue pendiente: hay que mostrar su panel. */
  readonly showRanking: boolean;
  /** true cuando ya no hay nada que esperar (búsqueda terminada y ranking sin pendientes). */
  readonly done: boolean;
  /** true cuando la página no muestra nada aún y ya hay resultados guardados (SC-002). */
  readonly showFirstResults: boolean;
  /** Resultados guardados que la página todavía no muestra. */
  readonly newResults: number;
  /** Avance del ranking con IA mientras se calcula; null si no se está calculando. */
  readonly ranking: { readonly scored: number; readonly total: number; readonly text: string } | null;
}

/** Mismo texto que pinta el servidor en `src/web/views/search.ts`. */
export function rankingCountText(scored: number, total: number): string {
  return total === 1 ? `${scored} de 1 vacante calificada` : `${scored} de ${total} vacantes calificadas`;
}

/** Tiempo desde que empezó el ranking: MM:SS, o H:MM:SS después de una hora. Vacío si no hay inicio. */
export function elapsedClock(startedAt: unknown, nowMs: number): string {
  if (typeof startedAt !== "string") return "";
  const start = Date.parse(startedAt);
  if (Number.isNaN(start)) return "";
  const total = Math.max(0, Math.floor((nowMs - start) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  const rest = `${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}

export function isTerminal(status: string): boolean {
  return TERMINAL.has(status);
}

/** Lo que lee un lector de pantalla en la barra de cada portal; lo mismo pinta el servidor. */
export function portalBarLabel(state: string): string {
  switch (state) {
    case "pending":
      return "en espera";
    case "running":
      return "buscando";
    case "ok":
      return "terminado";
    default:
      return "falló";
  }
}

/** Mismo texto que pinta el servidor en `src/web/views/search.ts`. */
export function portalText(state: string, count: number, error?: string): string {
  switch (state) {
    case "pending":
      return "en espera";
    case "running":
      return `buscando… ${count} encontradas`;
    case "ok":
      return `listo, ${count} vacantes`;
    default:
      return `falló: ${error ?? "error desconocido"}`;
  }
}

/** Misma hora que pinta el servidor (`mexicoClock`). */
export function mexicoClock(iso: unknown): string {
  if (typeof iso !== "string") return "";
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Mexico_City",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(at);
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function rankingView(data: Record<string, unknown>, total: number): ProgressView["ranking"] {
  if (data.rankingStatus !== "pending") return null;
  const raw = record(data.ranking).scored;
  const scored = Number.isInteger(raw) ? Math.min(Number(raw), total) : 0;
  return { scored, total, text: rankingCountText(scored, total) };
}

/** Traduce el JSON de `/search/:id/progress` a lo que se muestra; `shown` son los resultados en pantalla. */
export function describeProgress(payload: unknown, shown = 0): ProgressView {
  const data = record(payload);
  const results = Number.isInteger(data.results) ? Number(data.results) : 0;
  const status = typeof data.status === "string" ? data.status : "";
  const portals = Array.isArray(data.portals) ? data.portals.map(record) : [];
  const finished = portals.filter((p) => p.state === "ok" || p.state === "failed").length;
  const found = portals.reduce((sum, p) => sum + (Number.isInteger(p.count) ? Number(p.count) : 0), 0);
  return {
    statusText: STATUS_LABELS[status] ?? "",
    portals: portals.map((p) => ({
      id: String(p.id ?? ""),
      state: String(p.state ?? ""),
      text: portalText(
        String(p.state ?? ""),
        Number(p.count ?? 0),
        typeof p.error === "string" ? p.error : undefined,
      ),
      time: mexicoClock(p.finishedAt),
    })),
    done: isTerminal(status) && data.rankingStatus !== "pending",
    showFirstResults: shown === 0 && results > 0,
    newResults: Math.max(0, results - shown),
    ranking: rankingView(data, results),
    search: { done: finished, total: portals.length, found, text: `${finished} de ${portals.length}` },
    showRanking: isTerminal(status) && data.rankingStatus === "pending",
  };
}

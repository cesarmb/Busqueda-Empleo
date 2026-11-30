// Resumen de métricas de la semana (003, FR-019, FR-020): la lectura más reciente de cada post, el total de la semana y
// la comparación por fórmula de gancho y por tipo de contenido. Un dato que la fuente no dio no cuenta como cero.
import type { MetricsReading } from "./types.js";

export interface PostReadings {
  readonly draftId: string;
  readonly formulaId: string | null;
  readonly pillar: string | null;
  readonly readings: readonly MetricsReading[];
}

export interface WeekTotals {
  readonly measured: number;
  readonly impressions: number;
  readonly reactions: number;
  readonly comments: number;
  readonly reshares: number;
}

/** Promedio de un grupo: interacciones (reacciones + comentarios + compartidos) e impresiones, si las hay. */
export interface GroupAverage {
  readonly key: string;
  readonly posts: number;
  readonly interactions: number;
  readonly impressions: number | null;
}

export interface MetricsSummary {
  readonly byPost: readonly { readonly draftId: string; readonly latest: MetricsReading | null }[];
  readonly week: WeekTotals;
  readonly byFormula: readonly GroupAverage[];
  readonly byPillar: readonly GroupAverage[];
}

const latestOf = (readings: readonly MetricsReading[]): MetricsReading | null =>
  [...readings].sort((a, b) => b.readAt.localeCompare(a.readAt))[0] ?? null;

const interactionsOf = (r: MetricsReading) => (r.reactions ?? 0) + (r.comments ?? 0) + (r.reshares ?? 0);

function average(values: readonly number[]): number | null {
  return values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

function groupBy(
  measured: readonly { readonly key: string | null; readonly latest: MetricsReading }[],
): GroupAverage[] {
  const groups = new Map<string, MetricsReading[]>();
  for (const { key, latest } of measured) {
    if (key === null || key === "") continue;
    groups.set(key, [...(groups.get(key) ?? []), latest]);
  }
  return [...groups]
    .map(([key, list]) => ({
      key,
      posts: list.length,
      interactions: average(list.map(interactionsOf)) ?? 0,
      impressions: average(list.flatMap((r) => (r.impressions === null ? [] : [r.impressions]))),
    }))
    .sort((a, b) => b.interactions - a.interactions || b.posts - a.posts || a.key.localeCompare(b.key));
}

export function summarizeMetrics(posts: readonly PostReadings[]): MetricsSummary {
  const byPost = posts.map((p) => ({ draftId: p.draftId, latest: latestOf(p.readings) }));
  const measured = posts.flatMap((p) => {
    const latest = latestOf(p.readings);
    return latest === null ? [] : [{ post: p, latest }];
  });
  const sum = (pick: (r: MetricsReading) => number | null) =>
    measured.reduce((total, { latest }) => total + (pick(latest) ?? 0), 0);
  return {
    byPost,
    week: {
      measured: measured.length,
      impressions: sum((r) => r.impressions),
      reactions: sum((r) => r.reactions),
      comments: sum((r) => r.comments),
      reshares: sum((r) => r.reshares),
    },
    byFormula: groupBy(measured.map(({ post, latest }) => ({ key: post.formulaId, latest }))),
    byPillar: groupBy(measured.map(({ post, latest }) => ({ key: post.pillar, latest }))),
  };
}

/** Resumen de la barra de fases (FR-020), por ejemplo "3 medidos · 1,240 impresiones". */
export function metricsNote(week: WeekTotals, published: number): string {
  if (week.measured === 0) return published === 0 ? "sin posts publicados" : `${published} por medir`;
  const measured = `${week.measured} ${week.measured === 1 ? "medido" : "medidos"}`;
  return week.impressions > 0
    ? `${measured} · ${week.impressions.toLocaleString("en-US")} impresiones`
    : measured;
}

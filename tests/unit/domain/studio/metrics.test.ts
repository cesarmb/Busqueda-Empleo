// 003, FR-019 y FR-020: números de cada post, total de la semana y comparación por fórmula de gancho y por tipo de
// contenido, con cuántos posts respalda cada promedio.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { metricsNote, summarizeMetrics } from "../../../../src/domain/studio/metrics.js";
import type { MetricsReading } from "../../../../src/domain/studio/types.js";

const reading = (draftId: string, readAt: string, over: Partial<MetricsReading> = {}): MetricsReading => ({
  id: `${draftId}-${readAt}`,
  draftId,
  readAt,
  source: "publora",
  impressions: 1000,
  membersReached: 800,
  reactions: 40,
  comments: 8,
  reshares: 2,
  ...over,
});

const posts = [
  {
    draftId: "a",
    formulaId: "F4",
    pillar: "Prueba social",
    readings: [
      reading("a", "2026-12-03T10:00:00Z", { impressions: 1500, reactions: 60 }),
      reading("a", "2026-12-02T10:00:00Z"),
    ],
  },
  {
    draftId: "b",
    formulaId: "F4",
    pillar: "Opinión",
    readings: [
      reading("b", "2026-12-03T10:00:00Z", { impressions: 500, reactions: 20, comments: 2, reshares: 0 }),
    ],
  },
  {
    draftId: "c",
    formulaId: "F10",
    pillar: "Opinión",
    readings: [
      reading("c", "2026-12-04T10:00:00Z", {
        source: "apify",
        impressions: null,
        membersReached: null,
        reactions: 9,
        comments: 1,
        reshares: 0,
      }),
    ],
  },
  { draftId: "d", formulaId: null, pillar: null, readings: [] },
];

describe("resumen de métricas", () => {
  it("toma la lectura más reciente de cada post", () => {
    const s = summarizeMetrics(posts);
    assert.deepEqual(
      s.byPost.map((p) => [p.draftId, p.latest?.reactions ?? null]),
      [
        ["a", 60],
        ["b", 20],
        ["c", 9],
        ["d", null],
      ],
    );
  });

  it("suma la semana con los posts medidos; un dato que falta no cuenta como cero", () => {
    assert.deepEqual(summarizeMetrics(posts).week, {
      measured: 3,
      impressions: 2000,
      reactions: 89,
      comments: 11,
      reshares: 2,
    });
  });

  it("compara por fórmula y por tipo de contenido, de la que más interacciones logra a la que menos", () => {
    const s = summarizeMetrics(posts);
    assert.deepEqual(s.byFormula, [
      { key: "F4", posts: 2, interactions: 46, impressions: 1000 },
      { key: "F10", posts: 1, interactions: 10, impressions: null },
    ]);
    assert.deepEqual(s.byPillar, [
      { key: "Prueba social", posts: 1, interactions: 70, impressions: 1500 },
      { key: "Opinión", posts: 2, interactions: 16, impressions: 500 },
    ]);
  });

  it("la barra resume la semana", () => {
    assert.equal(metricsNote(summarizeMetrics(posts).week, 4), "3 medidos · 2,000 impresiones");
    assert.equal(metricsNote(summarizeMetrics([]).week, 0), "sin posts publicados");
    const unmeasured = posts.filter((p) => p.readings.length === 0);
    assert.equal(metricsNote(summarizeMetrics(unmeasured).week, 1), "1 por medir");
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sortByRecency, sortByScore } from "../../../src/domain/ordering.js";

const today = "2026-11-27";
const v = (id: string, publishedOn: string, approx = false, score: number | null = null) => ({
  id,
  publishedOn,
  publishedApprox: approx,
  score,
});

describe("orden de resultados", () => {
  it("sin ranking, de más reciente a más antigua", () => {
    const sorted = sortByRecency([v("a", "2026-11-01"), v("b", "2026-11-26"), v("c", "2026-11-20")], today);
    assert.deepEqual(
      sorted.map((x) => x.id),
      ["b", "c", "a"],
    );
  });

  it("las aproximadas van después de las exactas de la misma edad", () => {
    const sorted = sortByRecency(
      [v("aprox", "Hace ~1 semana", true), v("exacta", "2026-11-20"), v("nueva", "2026-11-27")],
      today,
    );
    assert.deepEqual(
      sorted.map((x) => x.id),
      ["nueva", "exacta", "aprox"],
    );
  });

  it("con ranking, por puntaje descendente y empates por fecha", () => {
    const sorted = sortByScore(
      [v("a", "2026-11-01", false, 70), v("b", "2026-11-26", false, 85), v("c", "2026-11-20", false, 85)],
      today,
    );
    assert.deepEqual(
      sorted.map((x) => x.id),
      ["b", "c", "a"],
    );
  });

  it("no modifica la lista original", () => {
    const list = [v("a", "2026-11-01"), v("b", "2026-11-26")];
    sortByRecency(list, today);
    assert.equal(list[0]?.id, "a");
  });
});

// 003, FR-012, FR-018, FR-021 y research R8: lo que costaría una lectura con Apify se muestra antes de confirmar,
// como un máximo redondeado hacia arriba a centavos.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateReaderCost, READER_LIMITS } from "../../../../src/domain/studio/studio-apify-cost.js";

describe("costo de las lecturas con Apify", () => {
  it("cobra el arranque de cada corrida y cada resultado posible, redondeado hacia arriba a centavos", () => {
    assert.equal(estimateReaderCost("post", 1).usd, 0.01);
    assert.equal(estimateReaderCost("recentPosts", 10).usd, 0.06);
    assert.equal(estimateReaderCost("comments", 100).usd, 0.51);
  });

  it("quién interactuó hace una corrida por tipo (reacciones y comentarios)", () => {
    assert.equal(estimateReaderCost("engagers", 50).usd, 0.51);
  });

  it("no pide más resultados que el límite de cada lectura", () => {
    assert.deepEqual(READER_LIMITS, { post: 1, recentPosts: 10, comments: 100, engagers: 50 });
    assert.equal(estimateReaderCost("comments", 500).usd, estimateReaderCost("comments", 100).usd);
    assert.equal(estimateReaderCost("comments", 0).usd, estimateReaderCost("comments", 1).usd);
  });
});

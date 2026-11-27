import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  APIFY_CONFIRM_THRESHOLD,
  APIFY_ITEMS_PER_RUN,
  estimateApifyCost,
} from "../../../src/domain/apify-cost.js";

describe("estimado de costo de Apify", () => {
  it("cuenta corridas por portal de Apify, tema y modalidad (presencial/híbrido y remoto)", () => {
    assert.equal(APIFY_ITEMS_PER_RUN, 50);
    assert.equal(APIFY_CONFIRM_THRESHOLD, 300);
    const one = estimateApifyCost(["linkedin", "occ"], {
      topics: ["java"],
      modalities: ["onsite", "remote"],
    });
    assert.equal(one.items, 200, "OCC también se lee con Apify");
    const many = estimateApifyCost(["linkedin", "indeed", "computrabajo"], {
      topics: ["java", "ia"],
      modalities: ["hybrid", "remote"],
    });
    assert.equal(many.items, 400);
    assert.equal(many.needsConfirmation, true);
    assert.equal(one.needsConfirmation, false);
  });

  it("da un estimado en dólares según el precio de cada actor", () => {
    const cost = estimateApifyCost(["linkedin", "indeed"], { topics: ["java"], modalities: ["remote"] });
    assert.equal(cost.items, 100);
    assert.equal(cost.usd, 50 * 0.002 + 50 * 0.0001);
  });

  it("OCC cuesta lo que cobra su actor por vacante", () => {
    const cost = estimateApifyCost(["occ"], { topics: ["java"], modalities: ["onsite"] });
    assert.equal(cost.usd, 50 * 0.001);
  });

  it("sin portales de Apify no cuesta nada", () => {
    assert.deepEqual(
      estimateApifyCost(["computrabajo", "hireline"], { topics: ["java"], modalities: ["remote"] }),
      {
        items: 0,
        usd: 0,
        needsConfirmation: false,
      },
    );
  });
});

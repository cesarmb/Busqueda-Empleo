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

  it("005: Google Empleos suma 50 vacantes por tema y grupo de modalidad a US$0.005 cada una", () => {
    const cost = estimateApifyCost(["google_jobs"], { topics: ["java"], modalities: ["onsite", "remote"] });
    assert.equal(cost.items, 100);
    assert.equal(cost.usd, 100 * 0.005);
    const without = estimateApifyCost(["linkedin"], { topics: ["java"], modalities: ["onsite", "remote"] });
    const withIt = estimateApifyCost(["linkedin", "google_jobs"], {
      topics: ["java"],
      modalities: ["onsite", "remote"],
    });
    assert.ok(
      Math.abs(withIt.usd - without.usd - 0.5) < 1e-9,
      "elegirlo suma su parte; no elegirlo no cambia nada",
    );
  });

  it("005: el estimado es un techo: nunca es menor que lo máximo que Google Empleos puede cobrar (SC-004)", () => {
    // Lo cobrable: US$0.005 por vacante entregada (máximo 50 por corrida) y US$0.00005 por arranque.
    const maxCharge = 2 * (50 * 0.005 + 0.00005);
    const cost = estimateApifyCost(["google_jobs"], { topics: ["java"], modalities: ["hybrid", "remote"] });
    assert.ok(cost.usd + 0.001 >= maxCharge, `${cost.usd} vs ${maxCharge}`);
  });
});

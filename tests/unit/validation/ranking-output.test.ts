import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RankableVacancy } from "../../../src/domain/ranking.js";
import { validateRankingOutput } from "../../../src/validation/ranking-output.js";

function rankable(id: string, description: string | null): RankableVacancy {
  return {
    id,
    title: "Java",
    company: "Acme",
    modality: "Remoto",
    location: "México",
    salary: null,
    publishedOn: "2026-11-20",
    english: "No verificado",
    applicants: null,
    description,
  };
}

const BATCH = [rankable("v1", "Spring Boot y microservicios"), rankable("v2", null)];

function output(...items: unknown[]): string {
  return JSON.stringify({ rankings: items });
}

describe("validación de la salida del ranking", () => {
  it("acepta una entrada por vacante y marca la fuente en el 'Por qué'", () => {
    const result = validateRankingOutput(
      output(
        { vacancyId: "v1", score: 88, why: "Java y Spring en el título", source: "description" },
        { vacancyId: "v2", score: 55, why: "Coincide el stack", source: "description" },
      ),
      BATCH,
    );
    assert.equal(result.ok, true);
    const [first, second] = result.ok ? result.rankings : [];
    assert.deepEqual(first, {
      vacancyId: "v1",
      score: 88,
      why: "Java y Spring en el título. Puntaje con descripción leída",
      source: "description",
    });
    assert.equal(
      second?.source,
      "card",
      "sin descripción la fuente es la tarjeta aunque el modelo diga otra cosa",
    );
    assert.match(second?.why ?? "", /\. Puntaje solo con tarjeta$/);
  });

  it("rechaza JSON inválido o sin la forma del esquema", () => {
    assert.equal(validateRankingOutput("no es json", BATCH).ok, false);
    assert.equal(validateRankingOutput(JSON.stringify({ otra: [] }), BATCH).ok, false);
    assert.equal(validateRankingOutput(output({ vacancyId: "v1", score: 50 }), BATCH).ok, false);
  });

  it("rechaza ids desconocidos, repetidos o faltantes", () => {
    const ok = { score: 50, why: "x", source: "card" };
    assert.equal(
      validateRankingOutput(output({ ...ok, vacancyId: "v1" }, { ...ok, vacancyId: "zz" }), BATCH).ok,
      false,
    );
    assert.equal(
      validateRankingOutput(output({ ...ok, vacancyId: "v1" }, { ...ok, vacancyId: "v1" }), BATCH).ok,
      false,
    );
    assert.equal(validateRankingOutput(output({ ...ok, vacancyId: "v1" }), BATCH).ok, false);
  });

  it("si faltan vacantes, devuelve las que sí llegaron para pedir solo las faltantes", () => {
    const result = validateRankingOutput(
      output({ vacancyId: "v1", score: 50, why: "x", source: "card" }),
      BATCH,
    );
    assert.equal(result.ok, false);
    assert.match(result.ok ? "" : result.reason, /Faltan vacantes/);
    assert.deepEqual(result.ok ? [] : (result.partial ?? []).map((r) => r.vacancyId), ["v1"]);
  });

  it("rechaza puntajes fuera de 0-100 o no enteros", () => {
    const base = { why: "x", source: "card", vacancyId: "v2" };
    for (const score of [-1, 101, 50.5, "80"]) {
      const result = validateRankingOutput(
        output({ vacancyId: "v1", score: 10, why: "x", source: "card" }, { ...base, score }),
        BATCH,
      );
      assert.equal(result.ok, false, String(score));
    }
  });
});

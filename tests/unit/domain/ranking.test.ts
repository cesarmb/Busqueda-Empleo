import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assignRanks,
  BATCH_SIZE,
  buildRankingInstructions,
  RANKING_CRITERIA,
  RANKING_SCHEMA,
  type RankableVacancy,
  toBatches,
} from "../../../src/domain/ranking.js";

function rankable(id: string, description: string | null = null): RankableVacancy {
  return {
    id,
    title: "Desarrollador Java",
    company: "Acme",
    modality: "Híbrido",
    location: "Ciudad de México",
    salary: null,
    publishedOn: "2026-11-20",
    english: "No verificado",
    applicants: null,
    description,
  };
}

describe("armado del ranking", () => {
  it("el encargo incluye los criterios de FR-017a y las vacantes con su fuente", () => {
    for (const c of [
      "tecnología central",
      "senior",
      "líder",
      "piso",
      "sector",
      "reciente",
      "postulantes",
      "junior",
      "frontend",
      "stack distinto",
      "inglés",
    ]) {
      assert.match(RANKING_CRITERIA.toLowerCase(), new RegExp(c), c);
    }
    const text = buildRankingInstructions([rankable("v1", "Spring Boot"), rankable("v2")], 40_000);
    assert.ok(text.includes(RANKING_CRITERIA));
    assert.match(text, /"id":"v1"/);
    assert.match(text, /"source":"description"/);
    assert.match(text, /"source":"card"/);
    assert.match(text, /40,000|40000/);
  });

  it("parte en lotes de hasta 50 vacantes", () => {
    assert.equal(BATCH_SIZE, 50);
    const batches = toBatches(Array.from({ length: 120 }, (_, i) => rankable(`v${i}`)));
    assert.deepEqual(
      batches.map((b) => b.length),
      [50, 50, 20],
    );
  });

  it("el esquema exige rankings con vacancyId, score 0-100, why y source", () => {
    const item = RANKING_SCHEMA.properties.rankings.items;
    assert.deepEqual([...item.required].sort(), ["score", "source", "vacancyId", "why"]);
    assert.deepEqual([item.properties.score.minimum, item.properties.score.maximum], [0, 100]);
    assert.equal(RANKING_SCHEMA.additionalProperties, false);
  });

  it("asigna el ranking por puntaje descendente", () => {
    const date = { publishedOn: "2026-11-20", publishedApprox: false };
    const dates = new Map([
      ["a", date],
      ["b", date],
      ["c", date],
    ]);
    const ranks = assignRanks(
      [
        { vacancyId: "a", score: 40 },
        { vacancyId: "b", score: 90 },
        { vacancyId: "c", score: 70 },
      ],
      dates,
      "2026-11-27",
    );
    assert.deepEqual(
      ranks,
      new Map([
        ["b", 1],
        ["c", 2],
        ["a", 3],
      ]),
    );
  });

  it("en un empate de puntaje va primero la más reciente, igual que la tabla (recorrido de quickstart)", () => {
    const dates = new Map([
      ["vieja", { publishedOn: "2026-11-02", publishedApprox: false }],
      ["nueva", { publishedOn: "2026-11-25", publishedApprox: false }],
    ]);
    const ranks = assignRanks(
      [
        { vacancyId: "vieja", score: 5 },
        { vacancyId: "nueva", score: 5 },
      ],
      dates,
      "2026-11-27",
    );
    assert.deepEqual(
      ranks,
      new Map([
        ["nueva", 1],
        ["vieja", 2],
      ]),
    );
  });
});

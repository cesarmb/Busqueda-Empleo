// 003, SC-006: las reglas propias clasifican bien al menos 8 de cada 10 cargos comunes (reclutamiento, ingeniería,
// dirección) de un conjunto de 50 titulares escritos para el proyecto (tests/fixtures/classify/headlines.json). Los
// titulares de otros oficios no deben quedar como reclutador, cliente ni colega.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyHeadline } from "../../src/domain/studio/classify.js";
import { fixtureJson } from "../helpers/fixture.js";

interface Row {
  readonly headline: string;
  readonly company: string;
  readonly class: "peer" | "recruiter" | "buyer" | "other";
}

const rows = fixtureJson<Row[]>("classify/headlines.json");

describe("clasificación por reglas con 50 titulares (SC-006)", () => {
  it("el conjunto tiene 50 titulares de los cuatro tipos", () => {
    assert.equal(rows.length, 50);
    for (const kind of ["peer", "recruiter", "buyer", "other"])
      assert.ok(
        rows.some((r) => r.class === kind),
        kind,
      );
  });

  it("80 % o más de los cargos comunes quedan bien clasificados", () => {
    const common = rows.filter((r) => r.class !== "other");
    const wrong = common.filter((r) => classifyHeadline(r.headline, r.company).class !== r.class);
    const rate = (common.length - wrong.length) / common.length;
    assert.ok(
      rate >= 0.8,
      `${Math.round(rate * 100)} %; fallan: ${wrong.map((r) => r.headline).join(" | ")}`,
    );
  });

  it("los otros oficios no se cuelan como reclutador, cliente ni colega", () => {
    const leaked = rows
      .filter((r) => r.class === "other")
      .filter((r) => !["other", "unknown"].includes(classifyHeadline(r.headline, r.company).class));
    assert.deepEqual(
      leaked.map((r) => r.headline),
      [],
    );
  });
});

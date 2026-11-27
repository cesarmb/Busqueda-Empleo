import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dedupeKey, mergeDuplicates } from "../../../src/domain/dedupe.js";
import type { Vacancy } from "../../../src/domain/vacancy.js";

function vacancy(over: Partial<Vacancy>): Vacancy {
  return {
    title: "Desarrollador Java Senior",
    company: "Babel",
    link: "https://example.com/1",
    modality: "Híbrido",
    location: "Ciudad de México",
    salary: null,
    publishedOn: "2026-11-20",
    publishedApprox: false,
    topic: "java",
    english: "No especifica",
    portals: ["occ"],
    applicants: null,
    description: null,
    ...over,
  };
}

describe("clave de duplicado", () => {
  it("ignora mayúsculas, acentos, Sr/Senior y modalidad o ciudad en el título", () => {
    assert.equal(
      dedupeKey("Babel", "Desarrollador JAVA Sr. - Híbrido CDMX"),
      dedupeKey("BABEL", "desarrollador java senior"),
    );
  });

  it("ignora la razón social de la empresa", () => {
    assert.equal(
      dedupeKey("Babel Sistemas de Información S. de R.L. de C.V.", "Desarrollador Java"),
      dedupeKey("Babel Sistemas de Información", "Desarrollador Java"),
    );
    assert.equal(dedupeKey("AsTecI S.A. de C.V.", "Java"), dedupeKey("AsTecI", "Java"));
  });

  it("puestos distintos no colisionan", () => {
    assert.notEqual(dedupeKey("Babel", "Desarrollador Java"), dedupeKey("Babel", "Desarrollador .NET"));
  });
});

describe("fusión de duplicados (FR-015)", () => {
  it("fusiona la misma vacante de dos portales y une los portales en orden", () => {
    const merged = mergeDuplicates([
      vacancy({ portals: ["occ"], salary: null }),
      vacancy({ portals: ["linkedin"], salary: null, description: "Java 8, Docker", applicants: 25 }),
      vacancy({ title: "Desarrollador .NET", portals: ["occ"] }),
    ]);
    assert.equal(merged.length, 2);
    const java = merged.find((v) => v.title.includes("Java"));
    assert.deepEqual(java?.portals, ["occ", "linkedin"]);
  });

  it("conserva la versión con más datos", () => {
    const merged = mergeDuplicates([
      vacancy({ portals: ["occ"], link: "https://occ/1", salary: "$60,000" }),
      vacancy({
        portals: ["linkedin"],
        link: "https://linkedin/1",
        description: "Java",
        applicants: 25,
        english: "Inglés básico",
      }),
    ]);
    assert.equal(merged[0]?.link, "https://linkedin/1");
    assert.equal(merged[0]?.salary, "$60,000", "completa el sueldo con el de la otra versión");
    assert.deepEqual(merged[0]?.portals, ["occ", "linkedin"]);
  });

  it("no repite un portal ya presente", () => {
    const merged = mergeDuplicates([vacancy({ portals: ["occ"] }), vacancy({ portals: ["occ"] })]);
    assert.deepEqual(merged[0]?.portals, ["occ"]);
  });
});

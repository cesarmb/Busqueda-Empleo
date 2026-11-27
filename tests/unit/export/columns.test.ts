import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { exportHeaders, exportRows } from "../../../src/export/columns.js";
import type { StoredVacancy } from "../../../src/storage/repositories/vacancies.js";

function vacancy(over: Partial<StoredVacancy> = {}): StoredVacancy {
  return {
    id: "v1",
    title: "Desarrollador Java",
    company: "Acme",
    link: "https://example.com/1",
    modality: "Híbrido",
    location: "Ciudad de México",
    salary: null,
    publishedOn: "2026-11-20",
    publishedApprox: false,
    topic: "java",
    english: "Inglés intermedio",
    portals: ["occ", "linkedin"],
    applicants: null,
    description: null,
    rank: null,
    score: null,
    why: null,
    scoreSource: null,
    ...over,
  };
}

describe("columnas de exportación", () => {
  it("sin ranking usa las 10 columnas del contrato", () => {
    assert.deepEqual(exportHeaders(false), [
      "Puesto",
      "Empresa",
      "Link",
      "Modalidad",
      "Ubicación",
      "Sueldo",
      "Publicada (aprox.)",
      "Tema",
      "Idioma",
      "Portal",
    ]);
  });

  it("con ranking agrega Ranking al inicio y Puntaje y Por qué al final", () => {
    const headers = exportHeaders(true);
    assert.equal(headers[0], "Ranking");
    assert.deepEqual(headers.slice(-2), ["Puntaje (0-100)", "Por qué"]);
    assert.equal(headers.length, 13);
  });

  it("une los portales con ' / ' y escribe 'Sueldo no publicado' si falta", () => {
    const [row] = exportRows([vacancy()], false);
    assert.deepEqual(row, [
      "Desarrollador Java",
      "Acme",
      "https://example.com/1",
      "Híbrido",
      "Ciudad de México",
      "Sueldo no publicado",
      "2026-11-20",
      "java",
      "Inglés intermedio",
      "OCC / LinkedIn",
    ]);
  });

  it("con ranking escribe Ranking y Puntaje como números, en el orden recibido", () => {
    const rows = exportRows(
      [
        vacancy({ id: "a", rank: 1, score: 91, why: "Java. Puntaje con descripción leída" }),
        vacancy({
          id: "b",
          rank: 2,
          score: 40,
          why: "Otro stack. Puntaje solo con tarjeta",
          salary: "$40,000",
        }),
      ],
      true,
    );
    assert.deepEqual(
      rows.map((r) => [r[0], r[6], r[11], r[12]]),
      [
        [1, "Sueldo no publicado", 91, "Java. Puntaje con descripción leída"],
        [2, "$40,000", 40, "Otro stack. Puntaje solo con tarjeta"],
      ],
    );
  });
});

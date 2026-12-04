import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { exportHeaders, exportRows, tableOrder } from "../../../src/export/columns.js";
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

describe("orden de la tabla", () => {
  it("con ranking sigue el número de ranking, también en empates de puntaje y fecha (recorrido de quickstart)", () => {
    const a = vacancy({ id: "a", rank: 16, score: 5 });
    const b = vacancy({ id: "b", rank: 15, score: 5 });
    const c = vacancy({ id: "c", rank: 1, score: 80 });
    assert.deepEqual(
      tableOrder("done", [a, b, c], "2026-11-27").map((v) => v.id),
      ["c", "b", "a"],
    );
  });

  it("sin ranking ordena de más reciente a más antigua", () => {
    const old = vacancy({ id: "old", publishedOn: "2026-11-01" });
    const recent = vacancy({ id: "recent", publishedOn: "2026-11-25" });
    assert.deepEqual(
      tableOrder("none", [old, recent], "2026-11-27").map((v) => v.id),
      ["recent", "old"],
    );
  });
});

describe("columnas de exportación", () => {
  it("sin ranking usa las 11 columnas del contrato (005 suma Vía)", () => {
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
      "Vía",
    ]);
  });

  it("con ranking agrega Ranking al inicio y Puntaje y Por qué al final", () => {
    const headers = exportHeaders(true);
    assert.equal(headers[0], "Ranking");
    assert.deepEqual(headers.slice(-2), ["Puntaje (0-100)", "Por qué"]);
    assert.equal(headers.length, 14);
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
      "",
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
      rows.map((r) => [r[0], r[6], r[12], r[13]]),
      [
        [1, "Sueldo no publicado", 91, "Java. Puntaje con descripción leída"],
        [2, "$40,000", 40, "Otro stack. Puntaje solo con tarjeta"],
      ],
    );
  });

  it("005: la columna Vía lleva la bolsa de Google Empleos", () => {
    const [row] = exportRows([vacancy({ portals: ["google_jobs"], via: "JobLeads" })], false);
    assert.deepEqual(row?.slice(-2), ["Google Empleos", "JobLeads"]);
  });
});

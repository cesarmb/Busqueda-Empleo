import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyEnglish, ENGLISH_LABELS } from "../../../src/domain/english-level.js";

describe("clasificación del inglés (FR-014)", () => {
  it("sin descripción leída es No verificado", () => {
    assert.equal(classifyEnglish(null), "No verificado");
  });

  it("sin mención es No especifica", () => {
    assert.equal(classifyEnglish("Java 17, Spring Boot y microservicios."), "No especifica");
  });

  it("clases de inglés como beneficio no cuentan", () => {
    assert.equal(classifyEnglish("Ofrecemos clases de inglés y SGMM."), "No especifica");
    assert.equal(classifyEnglish("Apoyo de cursos de ingles 1000 pesos"), "No especifica");
  });

  it("niveles avanzados: C1, avanzado, fluent, bilingüe", () => {
    assert.equal(classifyEnglish("Inglés avanzado C1"), "Inglés avanzado");
    assert.equal(classifyEnglish("Advanced English is mandatory"), "Inglés avanzado");
    assert.equal(classifyEnglish("Fluent English"), "Inglés avanzado");
    assert.equal(classifyEnglish("Bilingual: fluent in both Spanish and English"), "Inglés avanzado");
    assert.equal(classifyEnglish("Nivel de inglés C1"), "Inglés avanzado");
  });

  it("intermedio-avanzado: B2, upper intermediate, intermedio a avanzado", () => {
    assert.equal(classifyEnglish("Fluent English (B2 - Upper Intermediate)"), "Inglés intermedio-avanzado");
    assert.equal(classifyEnglish("Inglés intermedio a avanzado deseable"), "Inglés intermedio-avanzado");
    assert.equal(classifyEnglish("English communication skills B2 or upper"), "Inglés intermedio-avanzado");
  });

  it("intermedio: intermedio, B1, conversacional", () => {
    assert.equal(classifyEnglish("Inglés intermedio"), "Inglés intermedio");
    assert.equal(classifyEnglish("Inglés conversacional obligatorio"), "Inglés intermedio");
    assert.equal(classifyEnglish("Language conversational English"), "Inglés intermedio");
  });

  it("básico", () => {
    assert.equal(classifyEnglish("Inglés básico"), "Inglés básico");
  });

  it("lectura técnica agrega el sufijo", () => {
    assert.equal(
      classifyEnglish("Inglés intermedio (lectura de documentos técnicos)"),
      "Inglés intermedio (lectura técnica)",
    );
    assert.equal(
      classifyEnglish("Inglés técnico para lectura de documentación"),
      "Inglés (nivel no especificado) (lectura técnica)",
    );
    assert.equal(
      classifyEnglish("Inglés de lectura y comprensión"),
      "Inglés (nivel no especificado) (lectura técnica)",
    );
  });

  it("mención sin nivel es nivel no especificado", () => {
    assert.equal(
      classifyEnglish("Excellent communication skills with proficiency in English"),
      "Inglés (nivel no especificado)",
    );
  });

  it("solo devuelve etiquetas permitidas", () => {
    for (const text of [null, "", "English C2", "ingles basico", "inglés"]) {
      const label = classifyEnglish(text);
      const base = label.replace(" (lectura técnica)", "");
      assert.ok((ENGLISH_LABELS as readonly string[]).includes(base), label);
    }
  });
});

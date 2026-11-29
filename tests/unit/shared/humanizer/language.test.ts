// 002, FR-022: idioma del borrador, español o inglés, y aviso de texto mixto.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { detectLanguage } from "../../../../src/shared/humanizer/language.js";

describe("detección de idioma", () => {
  it("reconoce español e inglés en textos cortos y largos", () => {
    assert.deepEqual(detectLanguage("Hoy aprendí que el código limpio es para los que vienen después."), {
      language: "es",
      mixed: false,
    });
    assert.deepEqual(
      detectLanguage("Today I learned that clean code is for the people who come after you."),
      {
        language: "en",
        mixed: false,
      },
    );
    assert.equal(detectLanguage("Me equivoqué.").language, "es");
    assert.equal(detectLanguage("I was wrong.").language, "en");
  });

  it("un texto mixto toma el idioma con más palabras y lo avisa", () => {
    const mixed =
      "Ayer tuve una entrevista para un puesto de backend y me fue bien. The interviewer asked about my last " +
      "project and the team.";
    const result = detectLanguage(mixed);
    assert.equal(result.mixed, true);
    assert.equal(result.language, "es");
  });

  it("sin palabras reconocibles usa español", () => {
    assert.deepEqual(detectLanguage("12345 !!! ???"), { language: "es", mixed: false });
  });
});

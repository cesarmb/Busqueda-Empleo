// 002, FR-020 y FR-025: total ponderado, regla de aprobación, faltantes y límites de largo.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { approval, MAX_POST_LENGTH, scoreText, totalOf } from "../../../../src/shared/humanizer/score.js";

const parts = (
  over: Partial<Record<"burstiness" | "specificity" | "slop" | "fingerprint" | "voice", number>>,
) => ({
  burstiness: 100,
  specificity: 100,
  slop: 100,
  fingerprint: 100,
  voice: 100,
  ...over,
});

describe("puntuación humana", () => {
  it("el total pondera Slop 30, Specificity 20, Voice 20, Burstiness 15 y Fingerprint 15", () => {
    assert.equal(totalOf(parts({})), 100);
    assert.equal(totalOf(parts({ slop: 0 })), 70);
    assert.equal(totalOf(parts({ specificity: 0 })), 80);
    assert.equal(totalOf(parts({ voice: 0 })), 80);
    assert.equal(totalOf(parts({ burstiness: 0 })), 85);
    assert.equal(totalOf(parts({ fingerprint: 0 })), 85);
  });

  it("se aprueba directo con 70 o más y ningún indicador por debajo de 55", () => {
    assert.deepEqual(approval(70, parts({ slop: 55 })), { approvable: true, missing: [] });
    const low = approval(64, parts({ slop: 41, fingerprint: 52 }));
    assert.equal(low.approvable, false);
    assert.deepEqual(low.missing, [
      "La puntuación total debe ser 70 o más (va en 64).",
      "Frases de relleno debe ser 55 o más (va en 41).",
      "Huella tipográfica debe ser 55 o más (va en 52).",
    ]);
    assert.equal(
      approval(90, parts({ voice: 54 })).approvable,
      false,
      "un indicador bajo basta para no aprobar",
    );
  });

  it("califica un texto real con su idioma, sus marcas y sus faltantes", () => {
    const score = scoreText(
      "En el mundo actual — sin lugar a dudas — la IA es crucial. Es fundamental adaptarse. Es clave innovar.",
    );
    assert.equal(score.language, "es");
    assert.ok(score.total < 70, String(score.total));
    assert.equal(score.approvable, false);
    assert.ok(score.marks.some((m) => m.kind === "cliche"));
    assert.ok(score.marks.some((m) => m.kind === "dash"));
    assert.ok(score.missing.length > 0);
  });

  it("respeta el idioma elegido a mano", () => {
    assert.equal(
      scoreText("Hoy aprendí algo nuevo. Mañana sigo. Y luego más.", { language: "en" }).language,
      "en",
    );
  });

  it("menos de 3 frases es un texto muy corto: no se califica ni se aprueba", () => {
    const score = scoreText("Una frase. Otra frase.");
    assert.equal(score.tooShort, true);
    assert.equal(score.approvable, false);
    assert.deepEqual(score.missing, ["El texto es muy corto para calificarlo: escribe al menos 3 frases."]);
  });

  it("más de 3,000 caracteres no se aprueba y dice cuántos sobran", () => {
    assert.equal(MAX_POST_LENGTH, 3000);
    const sentence = "En marzo de 2026 migré 12 servicios a Java 25 en Acme y bajé 40% el tiempo. ¿Y tú? ";
    const long = sentence.repeat(Math.ceil(3010 / sentence.length));
    const score = scoreText(long);
    assert.equal(score.overBy, long.length - 3000);
    assert.equal(score.approvable, false);
    assert.ok(score.missing.some((m) => m.includes(`${long.length - 3000}`)));
  });
});

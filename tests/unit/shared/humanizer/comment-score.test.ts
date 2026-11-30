// 003, FR-013 (cambio pedido el 2026-11-30): un comentario o una respuesta son cortos, así que no se les pide un mínimo
// de frases. El total pondera Frases de relleno, Huella tipográfica y Naturalidad; solo las dos primeras son mínimos
// obligatorios. Ritmo y Datos concretos se muestran pero no cuentan: en una o dos frases no dicen nada, y una pregunta
// a otra persona casi nunca está en primera persona, que es lo que mide Naturalidad.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  COMMENT_PARTS,
  commentTotalOf,
  MAX_COMMENT_LENGTH,
  scoreComment,
} from "../../../../src/shared/humanizer/comment-score.js";

const parts = (
  over: Partial<Record<"burstiness" | "specificity" | "slop" | "fingerprint" | "voice", number>>,
) => ({
  burstiness: 0,
  specificity: 0,
  slop: 100,
  fingerprint: 100,
  voice: 100,
  ...over,
});

describe("calificación de comentarios y respuestas", () => {
  it("el total pondera Frases de relleno 50, Huella tipográfica 25 y Naturalidad 25, sin Ritmo ni Datos", () => {
    assert.deepEqual(
      COMMENT_PARTS.map((p) => [p.key, p.required]),
      [
        ["slop", true],
        ["fingerprint", true],
        ["voice", false],
      ],
    );
    assert.equal(commentTotalOf(parts({})), 100);
    assert.equal(commentTotalOf(parts({ slop: 0 })), 50);
    assert.equal(commentTotalOf(parts({ fingerprint: 0 })), 75);
    assert.equal(commentTotalOf(parts({ voice: 0 })), 75);
    assert.equal(commentTotalOf(parts({ burstiness: 100, specificity: 100 })), 100, "no cuentan");
  });

  it("una sola pregunta limpia se puede aprobar: no hay mínimo de frases ni de primera persona", () => {
    const score = scoreComment("¿Cuánto tardaron en mover el primer servicio?");
    assert.equal(score.tooShort, false);
    assert.equal(score.approvable, true, score.missing.join(" "));
    assert.ok(score.voice < 55, "Naturalidad baja, pero no frena");
    assert.ok(!score.missing.some((m) => /Ritmo|Datos concretos|Naturalidad/.test(m)));
  });

  it("las frases de relleno y la huella tipográfica siguen frenando la aprobación", () => {
    const sloppy = scoreComment("En el mundo actual, la sinergia lo es todo — sin duda.​");
    assert.equal(sloppy.approvable, false);
    assert.ok(sloppy.missing.some((m) => /Frases de relleno|Huella tipográfica|puntuación total/.test(m)));
    assert.ok(sloppy.marks.length > 0, "conserva las marcas para resaltar");
  });

  it(`un texto vacío o de más de ${MAX_COMMENT_LENGTH} caracteres no se aprueba`, () => {
    assert.equal(scoreComment("   ").approvable, false);
    assert.match(scoreComment("   ").missing.join(" "), /Escribe/);
    const long = scoreComment(`${"Probamos con doce servicios y medimos cada uno. ".repeat(30)}`);
    assert.equal(long.approvable, false);
    assert.match(long.missing.join(" "), /1,250/);
  });
});

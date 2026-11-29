// 002, SC-001 sin reloj real (constitución I): el trabajo de calificar crece de forma lineal con el largo del texto.
// La velocidad en milisegundos se mide aparte con `npm run bench`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scoreText } from "../../../../src/shared/humanizer/score.js";

const SAMPLE =
  "En marzo de 2026 migré 12 servicios a Java 25 en Acme. Fue duro — muy duro. ¿Valió la pena? " +
  "Sin lugar a dudas, bajamos 40% el tiempo de despliegue y nadie volvió a quedarse de noche. ";

function steps(text: string): number {
  const counter = { steps: 0 };
  scoreText(text, { counter });
  return counter.steps;
}

describe("el humanizador escala de forma lineal", () => {
  it("cuenta trabajo para cualquier texto", () => {
    assert.ok(steps(SAMPLE) > 0);
  });

  it("el doble de texto cuesta cerca del doble de pasos, no el cuádruple", () => {
    const base = SAMPLE.repeat(8);
    const ratio = steps(base.repeat(2)) / steps(base);
    assert.ok(ratio > 1.6 && ratio < 2.4, `proporción ${ratio.toFixed(2)}`);
  });
});

// 002, SC-002: en 20 textos (10 en español y 10 en inglés; mitad humanos y mitad generados por IA sin editar), al
// menos 8 de cada 10 generados quedan bajo 70 y al menos 8 de cada 10 humanos en 70 o más.
// Los textos viven en tests/fixtures/humanizer/{es,en}/{human,ai}/*.txt (su README dice de dónde sale cada uno).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { scoreText } from "../../src/shared/humanizer/score.js";

const ROOT = "tests/fixtures/humanizer";

function texts(kind: "human" | "ai"): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  for (const language of ["es", "en"]) {
    const dir = join(ROOT, language, kind);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)
      .filter((f) => f.endsWith(".txt"))
      .sort()) {
      out.push({ file: `${language}/${kind}/${file}`, text: readFileSync(join(dir, file), "utf8") });
    }
  }
  return out;
}

describe("corpus del humanizador (SC-002)", () => {
  const human = texts("human");
  const ai = texts("ai");

  it("los textos generados por IA quedan bajo 70 en al menos 8 de cada 10", (t) => {
    if (ai.length < 10) {
      t.todo(`faltan textos generados (hay ${ai.length} de 10, tarea T036)`);
      return;
    }
    const passed = ai.filter(({ text }) => scoreText(text).total < 70);
    const report = ai.map(({ file, text }) => `${file}: ${scoreText(text).total}`).join("\n");
    assert.ok(
      passed.length >= Math.ceil(ai.length * 0.8),
      `solo ${passed.length} de ${ai.length}:\n${report}`,
    );
  });

  it("los textos escritos por personas quedan en 70 o más en al menos 8 de cada 10", (t) => {
    if (human.length < 10) {
      t.todo(`faltan textos de personas (hay ${human.length} de 10, tarea T036)`);
      return;
    }
    const passed = human.filter(({ text }) => scoreText(text).total >= 70);
    const report = human.map(({ file, text }) => `${file}: ${scoreText(text).total}`).join("\n");
    assert.ok(
      passed.length >= Math.ceil(human.length * 0.8),
      `solo ${passed.length} de ${human.length}:\n${report}`,
    );
  });
});

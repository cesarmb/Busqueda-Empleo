// 002, FR-020 y FR-023: frases cliché por idioma, con su posición, motivo y sugerencia.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { slop } from "../../../../src/shared/humanizer/checks.js";
import { LEXICON_EN } from "../../../../src/shared/humanizer/lexicon-en.js";
import { LEXICON_ES } from "../../../../src/shared/humanizer/lexicon-es.js";

describe("Slop density: clichés de texto generado", () => {
  it("detecta clichés en español con su posición exacta", () => {
    const text =
      "En el mundo actual, sin lugar a dudas la IA cambió todo. Cabe destacar que es crucial adaptarse.";
    const { score, marks } = slop(text, "es");
    const found = marks.map((m) => text.slice(m.start, m.end).toLowerCase());
    for (const phrase of ["en el mundo actual", "sin lugar a dudas", "cabe destacar", "es crucial"])
      assert.ok(found.includes(phrase), `falta "${phrase}" en ${JSON.stringify(found)}`);
    assert.ok(score < 55, String(score));
    for (const m of marks) {
      assert.equal(m.kind, "cliche");
      assert.ok(m.reason.length > 0);
      assert.ok(m.suggestion.length > 0);
    }
  });

  it("detecta clichés en inglés sin importar mayúsculas", () => {
    const text = "In today's fast-paced world, we must Delve into this game-changer.";
    const found = slop(text, "en").marks.map((m) => text.slice(m.start, m.end).toLowerCase());
    for (const phrase of ["in today's fast-paced world", "delve", "game-changer"])
      assert.ok(found.includes(phrase), `falta "${phrase}" en ${JSON.stringify(found)}`);
  });

  it("no busca los clichés del otro idioma", () => {
    assert.equal(slop("In today's fast-paced world we delve.", "es").marks.length, 0);
    assert.equal(slop("En el mundo actual, sin lugar a dudas.", "en").marks.length, 0);
  });

  it("un texto sin clichés saca 100", () => {
    assert.equal(slop("Ayer migré 12 servicios a Java 25. Tardé 4 horas.", "es").score, 100);
  });

  it("cada idioma tiene al menos 40 entradas propias con motivo y sugerencia", () => {
    for (const lexicon of [LEXICON_ES, LEXICON_EN]) {
      assert.ok(lexicon.length >= 40, String(lexicon.length));
      for (const entry of lexicon) {
        assert.ok(entry.reason.length > 0 && entry.suggestion.length > 0, String(entry.pattern));
      }
    }
  });
});

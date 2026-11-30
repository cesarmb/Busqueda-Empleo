// 002, FR-021 y accesibilidad (T084): lo que marca el humanizador también se lee como texto, no solo como color.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findings, MAX_FINDINGS } from "../../../../src/shared/humanizer/findings.js";
import type { Mark } from "../../../../src/shared/humanizer/types.js";

const mark = (start: number, end: number, kind: Mark["kind"] = "cliche"): Mark => ({
  start,
  end,
  kind,
  reason: `motivo ${start}`,
  suggestion: `sugerencia ${start}`,
});

describe("hallazgos del humanizador", () => {
  it("cada marca da su fragmento, motivo y sugerencia, en orden del texto", () => {
    const text = "Hola mundo. En el mundo actual todo cambia.";
    assert.deepEqual(findings(text, [mark(12, 30), mark(0, 4)]), {
      items: [
        { fragment: "Hola", reason: "motivo 0", suggestion: "sugerencia 0" },
        { fragment: "En el mundo actual", reason: "motivo 12", suggestion: "sugerencia 12" },
      ],
      more: 0,
    });
  });

  it("un carácter invisible se nombra, y un fragmento largo se recorta", () => {
    const text = `a​b ${"x".repeat(80)}`;
    const out = findings(text, [mark(1, 2, "invisible"), mark(4, 84)]);
    assert.equal(out.items[0]?.fragment, "(carácter invisible)");
    assert.equal(out.items[1]?.fragment, `${"x".repeat(40)}…`);
  });

  it(`muestra hasta ${MAX_FINDINGS} y cuenta las demás`, () => {
    const marks = Array.from({ length: MAX_FINDINGS + 3 }, (_, i) => mark(i, i + 1));
    const out = findings("y".repeat(40), marks);
    assert.equal(out.items.length, MAX_FINDINGS);
    assert.equal(out.more, 3);
  });
});

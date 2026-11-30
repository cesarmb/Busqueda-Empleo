// 002, FR-021 y FR-023: lógica pura de la calificación en vivo (resaltado y lo que se pinta).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findingsHtml, highlightHtml, scoreView } from "../../../src/client/humanizer-live-model.js";
import { scoreText } from "../../../src/shared/humanizer/score.js";

describe("modelo del humanizador en vivo", () => {
  it("pinta el texto escapado con cada marca envuelta y su motivo como título", () => {
    const text = "Hola <b>mundo</b> — en el mundo actual.";
    const marks = scoreText(text).marks;
    const out = highlightHtml(text, marks);
    assert.ok(out.includes("&lt;b&gt;mundo&lt;/b&gt;"), "escapa el HTML del usuario");
    assert.match(out, /<mark class="mark-dash" title="[^"]+">—<\/mark>/);
    assert.match(out, /<mark class="mark-cliche" title="[^"]+">en el mundo actual<\/mark>/);
    assert.ok(out.endsWith("\n"), "un salto final para que la capa mida igual que el editor");
  });

  it("si dos marcas se encimen, gana la primera y el texto no se repite", () => {
    const out = highlightHtml("abcdef", [
      { start: 0, end: 4, kind: "cliche", reason: "r1", suggestion: "s1" },
      { start: 2, end: 6, kind: "dash", reason: "r2", suggestion: "s2" },
    ]);
    assert.equal(out.replace(/<[^>]+>/g, ""), "abcdef\n");
  });

  it("resume la nota, las barras, el idioma, los faltantes y si se puede aprobar", () => {
    const view = scoreView(scoreText("En el mundo actual — es crucial. Es clave. Es fundamental innovar."));
    assert.equal(view.language, "es");
    assert.equal(view.approvable, false);
    assert.equal(view.bars.length, 5);
    assert.deepEqual(
      view.bars.map((b) => b.name),
      ["Ritmo", "Datos concretos", "Frases de relleno", "Huella tipográfica", "Naturalidad"],
    );
    for (const bar of view.bars) assert.ok(bar.low === bar.value < 55);
    assert.ok(view.missing.length > 0);
    assert.match(view.total, /^\d{1,3}$/);
  });
});

describe("lista de hallazgos en vivo", () => {
  it("escapa lo que escribió la persona y cuenta lo que no cabe", () => {
    const text = "<b>hola</b> mundo";
    const marks = Array.from({ length: 10 }, (_, i) => ({
      start: 0,
      end: 11,
      kind: "cliche" as const,
      reason: `motivo ${i}`,
      suggestion: "<script>",
    }));
    const out = findingsHtml(text, marks);
    assert.ok(!out.includes("<b>") && !out.includes("<script>"), "no inyecta HTML");
    assert.ok(out.includes("&lt;b&gt;hola&lt;/b&gt;"));
    assert.match(out, /y 2 más/);
  });
});

// 002, FR-018: vista previa como en LinkedIn, con el corte de "…ver más" y el conteo frente al máximo.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { linkedinPreview, PREVIEW_CHARS } from "../../../../src/domain/studio/preview.js";

describe("vista previa de LinkedIn", () => {
  it("un texto corto se ve completo", () => {
    const p = linkedinPreview("Hoy aprendí algo.\nMañana sigo.");
    assert.equal(p.cut, false);
    assert.equal(p.visible, "Hoy aprendí algo.\nMañana sigo.");
    assert.equal(p.hidden, "");
  });

  it("corta a las 3 líneas aunque no llegue a 210 caracteres", () => {
    const p = linkedinPreview("Uno.\nDos.\nTres.\nCuatro.\nCinco.");
    assert.equal(p.cut, true);
    assert.equal(p.visible, "Uno.\nDos.\nTres.");
    assert.equal(p.hidden, "\nCuatro.\nCinco.");
  });

  it("corta a los 210 caracteres sin partir palabras", () => {
    assert.equal(PREVIEW_CHARS, 210);
    const text = `${"palabra ".repeat(40)}final`;
    const p = linkedinPreview(text);
    assert.equal(p.cut, true);
    assert.ok(p.visible.length <= 210);
    assert.ok(p.visible.endsWith("palabra"), "termina en una palabra completa");
    assert.equal(p.visible + p.hidden, text);
  });

  it("cuenta los caracteres y cuántos sobran de 3,000", () => {
    assert.deepEqual(
      { length: linkedinPreview("abc").length, overBy: linkedinPreview("abc").overBy },
      { length: 3, overBy: 0 },
    );
    assert.equal(linkedinPreview("x".repeat(3005)).overBy, 5);
  });
});

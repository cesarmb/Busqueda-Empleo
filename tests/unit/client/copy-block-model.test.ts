// 006, SC-005: "Copiar bloque" copia exactamente el texto propuesto; si el navegador no deja copiar, pide seleccionar.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COPIED, copyPlan, MANUAL_COPY, resultMessage } from "../../../src/client/copy-block-model.js";

describe("modelo de Copiar bloque", () => {
  it("la acción es copiar exactamente el texto del bloque", () => {
    const text = "Backend Java Senior\n\nPagos y microservicios";
    assert.deepEqual(copyPlan(text, true), { action: "copy", text });
  });

  it("sin portapapeles la acción es seleccionar, con su mensaje", () => {
    assert.deepEqual(copyPlan("hola", false), { action: "select", message: MANUAL_COPY });
    assert.equal(MANUAL_COPY, "Selecciona y copia con Ctrl+C");
  });

  it("el mensaje dice Copiado si salió bien y pide seleccionar si falló", () => {
    assert.equal(resultMessage(true), COPIED);
    assert.equal(COPIED, "Copiado");
    assert.equal(resultMessage(false), MANUAL_COPY);
  });
});

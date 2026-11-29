// 002, FR-016: los datos del borrador que no vienen de la idea, la voz ni las historias se marcan para revisarlos.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findUnsupported } from "../../../../src/domain/studio/unsupported-facts.js";

describe("datos sin respaldo", () => {
  it("marca cifras, porcentajes, montos y nombres que no están en ninguna fuente", () => {
    const draft =
      "En 2025 bajé 40% el tiempo de despliegue en Acme. Ahorramos $12,500 y ahora trabajo con Globex en 3 países.";
    const sources = ["Bajé el tiempo de despliegue en Acme en 2025."];
    assert.deepEqual(findUnsupported(draft, sources), ["40%", "$12,500", "Globex", "3"]);
  });

  it("no marca lo que sí aparece en la idea, la voz o las historias, aunque cambie el formato", () => {
    const draft = "Migré 1,200 servicios con Java en Acme y bajé 40 % los errores.";
    const sources = ["Acme", "migré 1200 servicios a Java", "Los errores bajaron 40%"];
    assert.deepEqual(findUnsupported(draft, sources), []);
  });

  it("la mayúscula que abre una frase no cuenta como nombre", () => {
    assert.deepEqual(findUnsupported("Hoy aprendí algo. Mañana sigo.", []), []);
  });

  it("los términos comunes (CV, IA, API, CEO, LinkedIn…) no son datos que haya que respaldar", () => {
    assert.deepEqual(findUnsupported("Subí mi CV a LinkedIn y el CEO usó la API de IA.", []), []);
  });

  it("no repite el mismo dato", () => {
    assert.deepEqual(findUnsupported("Globex esto. Y Globex aquello con Globex.", []), ["Globex"]);
  });
});

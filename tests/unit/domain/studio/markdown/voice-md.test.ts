// 002, FR-006 y SC-005: voice.md de ida y vuelta sin pérdida; lo que no se reconoce se informa.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { exportVoiceMd, importVoiceMd } from "../../../../../src/domain/studio/markdown/voice-md.js";
import type { Voice } from "../../../../../src/domain/studio/types.js";

const VOICE: Voice = {
  whoIAm: "Desarrollador Java backend con 12 años en banca.\nAhora construyo herramientas con IA.",
  audience: "Reclutadores y líderes técnicos en México",
  tone: "Directo, con datos y algo de humor seco",
  wordsIUse: ["Java", "microservicios", "a mano"],
  wordsIAvoid: ["sinergia", "apasionado"],
  topics: ["búsqueda de empleo", "IA práctica"],
};

const EMPTY: Voice = { whoIAm: "", audience: "", tone: "", wordsIUse: [], wordsIAvoid: [], topics: [] };

describe("voice.md", () => {
  it("exporta secciones ## con viñetas - **Campo:** valor", () => {
    const md = exportVoiceMd(VOICE);
    assert.match(md, /^# VOICE/m);
    assert.match(md, /^## Identity$/m);
    assert.match(md, /^- \*\*Who I am:\*\* Desarrollador Java backend con 12 años en banca\.$/m);
    assert.match(md, /^ {2}Ahora construyo herramientas con IA\.$/m, "las líneas siguientes van con sangría");
    assert.match(md, /^- \*\*Words I use:\*\* Java, microservicios, a mano$/m);
  });

  it("ida y vuelta sin perder nada (SC-005), también con la voz vacía", () => {
    for (const voice of [VOICE, EMPTY]) {
      const back = importVoiceMd(exportVoiceMd(voice));
      assert.deepEqual(back.voice, voice);
      assert.deepEqual(back.ignored, []);
    }
  });

  it("acepta los nombres de campo en español y sin negritas, en cualquier orden", () => {
    const md = [
      "# Mi voz",
      "- Temas: IA, empleo",
      "- **Quién soy:** Cesar",
      "- **A quién le escribo:** reclutadores",
      "- **Tono:** directo",
      "- **Palabras que uso:** Java",
      "- **Palabras que evito:** sinergia; disruptivo",
    ].join("\n");
    const { voice, ignored } = importVoiceMd(md);
    assert.deepEqual(voice, {
      whoIAm: "Cesar",
      audience: "reclutadores",
      tone: "directo",
      wordsIUse: ["Java"],
      wordsIAvoid: ["sinergia", "disruptivo"],
      topics: ["IA", "empleo"],
    });
    assert.deepEqual(ignored, []);
  });

  it("informa las líneas que no entiende y deja vacío lo que falta", () => {
    const { voice, ignored } = importVoiceMd(
      "## Identity\n- **Who I am:** Ana\nTexto suelto\n- **Color:** azul\n",
    );
    assert.equal(voice.whoIAm, "Ana");
    assert.equal(voice.tone, "");
    assert.deepEqual(ignored, ["Texto suelto", "- **Color:** azul"]);
  });
});

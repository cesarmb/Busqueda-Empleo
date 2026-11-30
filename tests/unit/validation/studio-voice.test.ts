// 002, data-model.md: límites de la voz (textos ≤ 1,000; listas ≤ 50 de ≤ 60) y de las historias (pregunta ≤ 500,
// respuesta 1–4,000).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkVoice, parseStoryForm, parseVoiceForm } from "../../../src/validation/studio-voice.js";

const form = (fields: Record<string, string>) => ({ get: (name: string) => fields[name] ?? null });

describe("formulario de voz", () => {
  it("separa las listas por comas o renglones, quita vacíos y repetidos", () => {
    const parsed = parseVoiceForm(
      form({
        whoIAm: "  Desarrollador Java  \r\n\r\n  en banca ",
        audience: "Reclutadores",
        tone: "",
        wordsIUse: "Java, microservicios\nJava,, ",
        wordsIAvoid: "",
        topics: "IA",
      }),
    );
    assert.deepEqual(parsed, {
      ok: true,
      value: {
        whoIAm: "Desarrollador Java\nen banca",
        audience: "Reclutadores",
        tone: "",
        wordsIUse: ["Java", "microservicios"],
        wordsIAvoid: [],
        topics: ["IA"],
      },
    });
  });

  it("rechaza textos de más de 1,000 y listas de más de 50 o con palabras de más de 60", () => {
    const long = parseVoiceForm(form({ tone: "a".repeat(1001) }));
    assert.equal(long.ok, false);
    assert.match(long.ok ? "" : long.message, /1,000|1000/);
    const many = Array.from({ length: 51 }, (_, i) => `p${i}`).join(",");
    assert.equal(parseVoiceForm(form({ topics: many })).ok, false);
    assert.equal(parseVoiceForm(form({ wordsIUse: "b".repeat(61) })).ok, false);
  });

  it("revisa con los mismos límites una voz importada", () => {
    const ok = { whoIAm: "Ana", audience: "", tone: "", wordsIUse: [], wordsIAvoid: [], topics: [] };
    assert.equal(checkVoice(ok).ok, true);
    assert.equal(checkVoice({ ...ok, whoIAm: "x".repeat(1001) }).ok, false);
  });
});

describe("formulario de historia", () => {
  it("acepta tema, pregunta opcional y respuesta", () => {
    assert.deepEqual(
      parseStoryForm(form({ topic: "number", question: " ¿Qué lograste? ", answer: " 45 a 6 min " })),
      {
        ok: true,
        value: { topic: "number", question: "¿Qué lograste?", answer: "45 a 6 min" },
      },
    );
    assert.deepEqual(parseStoryForm(form({ topic: "other", answer: "Algo" })), {
      ok: true,
      value: { topic: "other", question: "", answer: "Algo" },
    });
  });

  it("rechaza un tema desconocido, una respuesta vacía o larga y una pregunta de más de 500", () => {
    assert.equal(parseStoryForm(form({ topic: "hobby", answer: "x" })).ok, false);
    assert.equal(parseStoryForm(form({ topic: "role", answer: "  " })).ok, false);
    assert.equal(parseStoryForm(form({ topic: "role", answer: "x".repeat(4001) })).ok, false);
    assert.equal(parseStoryForm(form({ topic: "role", answer: "x", question: "q".repeat(501) })).ok, false);
  });
});

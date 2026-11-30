// 002, contracts/studio-writer.md: la salida de la IA para un borrador se valida antes de guardar nada.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  validateComments,
  validateInterviewQuestion,
  validatePostDraft,
  validateReply,
} from "../../../src/validation/studio-output.js";

const ok = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    hooks: ["Gancho uno", "Gancho dos", "Gancho tres"],
    body: "El cuerpo del post.",
    ...over,
  });

describe("salida de la IA para un borrador", () => {
  it("acepta exactamente 3 ganchos de 1 a 300 caracteres y un cuerpo de 1 a 2,700", () => {
    assert.deepEqual(validatePostDraft(ok()), {
      ok: true,
      value: { hooks: ["Gancho uno", "Gancho dos", "Gancho tres"], body: "El cuerpo del post." },
    });
  });

  it("recorta espacios de más", () => {
    const r = validatePostDraft(ok({ hooks: ["  Uno  ", "Dos", "Tres"], body: "  Cuerpo  " }));
    assert.deepEqual(r.ok ? r.value : null, { hooks: ["Uno", "Dos", "Tres"], body: "Cuerpo" });
  });

  it("rechaza lo que no cumple", () => {
    const bad = [
      "no es json",
      JSON.stringify({ hooks: ["a", "b"], body: "x" }),
      JSON.stringify({ hooks: ["a", "b", "c", "d"], body: "x" }),
      ok({ hooks: ["a", "", "c"] }),
      ok({ hooks: ["a", "b", "x".repeat(301)] }),
      ok({ body: "" }),
      ok({ body: "x".repeat(2701) }),
      ok({ hooks: ["a", 2, "c"] }),
    ];
    for (const text of bad) assert.equal(validatePostDraft(text).ok, false, text.slice(0, 40));
  });
});

describe("salida de la IA para la entrevista", () => {
  const q = (topic: string, question: string) => JSON.stringify({ topic, question });
  it("acepta un tema válido y una pregunta de 10 a 500 caracteres", () => {
    assert.deepEqual(validateInterviewQuestion(q("lesson", "  ¿Qué aprendiste al migrar a la nube?  "), []), {
      ok: true,
      value: { topic: "lesson", question: "¿Qué aprendiste al migrar a la nube?" },
    });
  });
  it("rechaza temas desconocidos, preguntas cortas o largas, repetidas y JSON roto", () => {
    assert.equal(validateInterviewQuestion(q("hobby", "¿Qué te gusta hacer?"), []).ok, false);
    assert.equal(validateInterviewQuestion(q("role", "¿Rol?"), []).ok, false);
    assert.equal(validateInterviewQuestion(q("role", "x".repeat(501)), []).ok, false);
    assert.equal(
      validateInterviewQuestion(q("role", "¿Cuál era tu rol?"), [" ¿cuál era tu ROL? "]).ok,
      false,
    );
    assert.equal(validateInterviewQuestion("{", []).ok, false);
    assert.equal(validateInterviewQuestion("[]", []).ok, false);
  });
});

describe("salida de la IA para comentarios y respuestas", () => {
  it("de 1 a 3 comentarios distintos de 1 a 1,250 caracteres, recortados", () => {
    assert.deepEqual(validateComments(JSON.stringify({ comments: [" Uno ", "Dos"] })), {
      ok: true,
      value: { comments: ["Uno", "Dos"] },
    });
    for (const bad of [
      { comments: [] },
      { comments: ["a", "b", "c", "d"] },
      { comments: ["x".repeat(1251)] },
      { comments: ["Igual", "igual "] },
      { comments: [3] },
      { otra: 1 },
    ])
      assert.equal(validateComments(JSON.stringify(bad)).ok, false, JSON.stringify(bad).slice(0, 40));
    assert.equal(validateComments("{").ok, false);
  });

  it("una respuesta de 1 a 1,250 caracteres", () => {
    assert.deepEqual(validateReply(JSON.stringify({ reply: " Gracias " })), {
      ok: true,
      value: { reply: "Gracias" },
    });
    assert.equal(validateReply(JSON.stringify({ reply: "" })).ok, false);
    assert.equal(validateReply(JSON.stringify({ reply: "x".repeat(1251) })).ok, false);
    assert.equal(validateReply("[]").ok, false);
  });
});

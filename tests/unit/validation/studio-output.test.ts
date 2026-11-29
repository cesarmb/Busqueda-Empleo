// 002, contracts/studio-writer.md: la salida de la IA para un borrador se valida antes de guardar nada.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validatePostDraft } from "../../../src/validation/studio-output.js";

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

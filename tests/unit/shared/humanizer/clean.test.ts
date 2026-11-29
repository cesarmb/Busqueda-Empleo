// 002, FR-024: "Limpiar lo mecánico" quita marcas tipográficas sin cambiar ninguna palabra.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fingerprint } from "../../../../src/shared/humanizer/checks.js";
import { cleanMechanical } from "../../../../src/shared/humanizer/clean.js";

const words = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? [];

describe("limpiar lo mecánico", () => {
  it("quita caracteres invisibles y cambia las rayas largas por puntuación normal", () => {
    const dirty = "Trabajé duro — y valió la pena.​ Fue largo—muy largo. Lo­gré﻿ el objetivo.";
    const clean = cleanMechanical(dirty);
    assert.equal(clean, "Trabajé duro, y valió la pena. Fue largo, muy largo. Logré el objetivo.");
    assert.equal(fingerprint(clean, "es").score, 100);
  });

  it("cambia la raya media usada como separador y las comillas tipográficas", () => {
    assert.equal(cleanMechanical("Fue largo – pero salió."), "Fue largo, pero salió.");
    assert.equal(cleanMechanical("She said “ship it” and it’s done."), 'She said "ship it" and it\'s done.');
  });

  it("no toca los rangos, las comillas angulares ni ninguna palabra", () => {
    const text = "Entre 2020–2024 me dijo «hazlo» y lo hice.";
    assert.equal(cleanMechanical(text), text);
    const long = "Uno — dos – tres​ cuatro “cinco” seis… siete";
    assert.deepEqual(words(cleanMechanical(long)), words(long));
  });
});

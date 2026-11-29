// 002, FR-021: la envoltura del humanizador en vivo recalcula 150 ms después de que la persona deja de escribir,
// pinta nota, barras, idioma y faltantes, y habilita "Aprobar" solo si se puede.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type LiveDocument,
  type LiveElement,
  startHumanizerLive,
} from "../../../src/client/humanizer-live.js";

function element(): LiveElement & { fire(type: string): void; attributes: Record<string, string> } {
  const listeners = new Map<string, () => void>();
  const attributes: Record<string, string> = {};
  return {
    value: "",
    textContent: "",
    innerHTML: "",
    disabled: false,
    attributes,
    setAttribute: (name, value) => {
      attributes[name] = value;
    },
    addEventListener: (type, fn) => {
      listeners.set(type, fn);
    },
    fire: (type) => listeners.get(type)?.(),
  };
}

function page() {
  const els = {
    text: element(),
    marks: element(),
    total: element(),
    language: element(),
    missing: element(),
    approve: element(),
    copy: element(),
    bars: Object.fromEntries(
      ["burstiness", "specificity", "slop", "fingerprint", "voice"].map((k) => [k, element()]),
    ),
  };
  const selectors: Record<string, LiveElement> = {
    "#quality-text": els.text,
    "#quality-marks": els.marks,
    '[data-score="total"]': els.total,
    "#quality-language": els.language,
    "#quality-missing": els.missing,
    "#approve": els.approve,
    "#copy-text": els.copy,
  };
  for (const [k, el] of Object.entries(els.bars)) selectors[`[data-bar="${k}"]`] = el;
  const document: LiveDocument = { querySelector: (s) => selectors[s] ?? null };
  return { document, els };
}

function scheduler() {
  let next = 1;
  const timers = new Map<number, { fn: () => void; ms: number }>();
  return {
    timers,
    setTimeout: (fn: () => void, ms: number) => {
      timers.set(next, { fn, ms });
      return next++;
    },
    clearTimeout: (id: number) => {
      timers.delete(id);
    },
    runAll: () => {
      for (const [id, t] of [...timers]) {
        timers.delete(id);
        t.fn();
      }
    },
  };
}

const BAD = "En el mundo actual — es crucial. Es clave. Es fundamental innovar.";

describe("humanizador en vivo", () => {
  it("sin el editor en la página no arranca", () => {
    const timer = scheduler();
    assert.equal(
      startHumanizerLive({ document: { querySelector: () => null }, ...timer, copy: async () => {} }),
      false,
    );
  });

  it("califica al arrancar y 150 ms después de cada cambio, cancelando el cálculo anterior", () => {
    const { document, els } = page();
    const timer = scheduler();
    els.text.value = BAD;
    assert.equal(startHumanizerLive({ document, ...timer, copy: async () => {} }), true);
    assert.match(els.total.textContent ?? "", /^\d+$/, "pinta la nota de inmediato");
    assert.equal(els.approve.disabled, true);
    assert.ok(els.marks.innerHTML?.includes("<mark"));
    assert.equal(els.language.value, "es");

    els.text.value = `${BAD} Uno.`;
    els.text.fire("input");
    els.text.fire("input");
    assert.equal(timer.timers.size, 1, "solo queda un cálculo pendiente");
    assert.equal([...timer.timers.values()][0]?.ms, 150);
    timer.runAll();
    assert.equal(els.bars.slop?.attributes.value !== undefined, true, "las barras son <meter> con su valor");
    assert.ok(els.missing.innerHTML?.includes("<li>"));
  });

  it("cambiar el idioma a mano recalcula con esa lista", () => {
    const { document, els } = page();
    const timer = scheduler();
    els.text.value = "Hoy aprendí algo nuevo. Mañana sigo. Y luego más cosas.";
    startHumanizerLive({ document, ...timer, copy: async () => {} });
    els.language.value = "en";
    els.language.fire("change");
    assert.equal(els.language.value, "en", "respeta la elección");
  });

  it("Copiar copia el texto del editor", async () => {
    const { document, els } = page();
    const timer = scheduler();
    const copied: string[] = [];
    els.text.value = "Texto final. Listo para copiar. De verdad.";
    startHumanizerLive({ document, ...timer, copy: async (t) => void copied.push(t) });
    els.copy.fire("click");
    await Promise.resolve();
    assert.deepEqual(copied, ["Texto final. Listo para copiar. De verdad."]);
  });
});

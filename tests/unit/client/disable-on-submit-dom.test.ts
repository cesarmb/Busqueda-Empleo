// 006, research R10: al enviar un formulario marcado con data-disable-on-submit, sus botones quedan deshabilitados y
// el botón presionado dice que se está trabajando. Así un segundo clic no pide otra llamada a la IA.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type SubmitForm, startDisableOnSubmit } from "../../../src/client/disable-on-submit.js";

function fakeForm() {
  const buttons = [
    {
      disabled: false,
      textContent: "Guardar" as string | null,
      dataset: {} as Record<string, string | undefined>,
    },
    {
      disabled: false,
      textContent: "💲 Calificar con IA" as string | null,
      dataset: {} as Record<string, string | undefined>,
    },
  ];
  let listener: ((event: { submitter?: unknown }) => void) | undefined;
  const form: SubmitForm = {
    addEventListener: (_type, l) => {
      listener = l;
    },
    querySelectorAll: () => buttons,
  };
  return { form, buttons, submit: (submitter?: unknown) => listener?.({ submitter }) };
}

describe("deshabilitar al enviar", () => {
  it("después del envío deshabilita todos los botones y marca el presionado como 'Trabajando…'", () => {
    const { form, buttons, submit } = fakeForm();
    const pending: (() => void)[] = [];
    const started = startDisableOnSubmit({ querySelectorAll: () => [form] }, (run) => pending.push(run));
    assert.equal(started, 1);
    submit(buttons[1]);
    assert.equal(buttons[1]?.disabled, false, "durante el evento sigue habilitado y su valor viaja");
    for (const run of pending) run();
    assert.deepEqual(
      buttons.map((b) => b.disabled),
      [true, true],
    );
    assert.equal(buttons[1]?.textContent, "Trabajando…");
    assert.equal(buttons[0]?.textContent, "Guardar");
  });

  it("sin formularios marcados no hace nada", () => {
    assert.equal(startDisableOnSubmit({ querySelectorAll: () => [] }), 0);
  });
});

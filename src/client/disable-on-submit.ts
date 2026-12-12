// 006, research R10: un formulario marcado con data-disable-on-submit deshabilita sus botones al enviarse, para que un
// segundo clic no pida otra llamada a la IA. El servidor igual rechaza el pedido repetido (409).

export interface SubmitButton {
  disabled: boolean;
  textContent: string | null;
}

export interface SubmitForm {
  addEventListener(type: "submit", listener: (event: { submitter?: unknown }) => void): void;
  querySelectorAll(selector: string): ArrayLike<SubmitButton>;
}

export interface SubmitDocument {
  querySelectorAll(selector: string): ArrayLike<SubmitForm>;
}

/**
 * Engancha los formularios marcados; devuelve cuántos. Se deshabilita en la siguiente vuelta (`defer`): un botón
 * deshabilitado durante el evento submit queda fuera del envío y se perdería su name y value (confirm=yes).
 */
export function startDisableOnSubmit(
  document: SubmitDocument,
  defer: (run: () => void) => void = (run) => setTimeout(run, 0),
): number {
  const forms = Array.from(document.querySelectorAll("form[data-disable-on-submit]"));
  for (const form of forms) {
    form.addEventListener("submit", (event) => {
      defer(() => {
        for (const button of Array.from(form.querySelectorAll("button[type=submit]"))) {
          button.disabled = true;
          if (button === event.submitter) button.textContent = "Trabajando…";
        }
      });
    });
  }
  return forms.length;
}

const g = globalThis as { readonly document?: SubmitDocument };
if (g.document !== undefined) startDisableOnSubmit(g.document);

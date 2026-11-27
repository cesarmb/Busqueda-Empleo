// Envoltura delgada de las casillas de Portales: guarda la selección al cambiar una casilla y muestra el aviso
// que decide el modelo. Recibe el DOM y `fetch` por parámetro para probarla sin navegador.
import { type PortalToggle, selectionBody, warningFor } from "./portal-toggles-model.js";

export interface ToggleInput {
  readonly value: string;
  checked: boolean;
  readonly dataset: Record<string, string | undefined>;
  addEventListener(type: "change", listener: () => void): void;
}

export interface ToggleDocument {
  querySelector(selector: string): {
    readonly dataset?: Record<string, string | undefined>;
    textContent?: string | null;
    hidden?: boolean;
  } | null;
  querySelectorAll(selector: string): ArrayLike<ToggleInput>;
}

export interface ToggleDeps {
  readonly document: ToggleDocument;
  readonly fetch: (
    url: string,
    init: { method: string; headers: Record<string, string>; body: string },
  ) => Promise<{ readonly ok: boolean }>;
}

function toToggle(input: ToggleInput): PortalToggle {
  return {
    id: input.value,
    name: input.dataset.portalName ?? input.value,
    requiresConnection: input.dataset.requiresConnection ?? null,
    connectionActive: input.dataset.connectionActive === "true",
  };
}

/** Arranca el guardado automático; false si la página no tiene la lista de portales. */
export function startPortalToggles(deps: ToggleDeps): boolean {
  const list = deps.document.querySelector("#portal-list");
  const csrf = list?.dataset?.csrf;
  if (list === null || csrf === undefined) return false;
  const inputs = Array.from(deps.document.querySelectorAll('input[name="portalIds"]'));

  for (const input of inputs) {
    input.addEventListener("change", () => {
      const warning = deps.document.querySelector(`[data-warning-for="${input.value}"]`);
      if (warning !== null) {
        const text = warningFor(toToggle(input), input.checked);
        warning.textContent = text ?? "";
        warning.hidden = text === null;
      }
      const body = selectionBody(inputs.filter((i) => i.checked).map((i) => i.value));
      void deps
        .fetch("/portals/selection", {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            accept: "application/json",
            "x-csrf-token": csrf,
          },
          body,
        })
        .catch(() => {
          // Sin red: el botón Guardar del formulario sigue disponible.
        });
    });
  }
  return true;
}

interface BrowserGlobals {
  readonly document?: ToggleDocument;
  fetch?(url: string, init: object): Promise<{ ok: boolean }>;
}

const g = globalThis as BrowserGlobals;
if (g.document !== undefined && g.fetch !== undefined) {
  const { document, fetch } = g;
  startPortalToggles({
    document,
    fetch: (url, init) => fetch.call(globalThis, url, { ...init, credentials: "same-origin" }),
  });
}

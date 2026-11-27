import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  startPortalToggles,
  type ToggleDocument,
  type ToggleInput,
} from "../../../src/client/portal-toggles.js";
import { flush } from "../../helpers/fakes.js";

function input(
  value: string,
  checked: boolean,
  dataset: Record<string, string>,
): ToggleInput & {
  fire(): void;
} {
  let listener: (() => void) | undefined;
  return {
    value,
    checked,
    dataset,
    addEventListener: (_type, fn) => {
      listener = fn;
    },
    fire: () => listener?.(),
  };
}

function page() {
  const occ = input("occ", true, { portalName: "OCC" });
  const linkedin = input("linkedin", false, {
    portalName: "LinkedIn",
    requiresConnection: "Apify",
    connectionActive: "false",
  });
  const warning = { textContent: "" as string | null, hidden: true };
  const document: ToggleDocument = {
    querySelector: (selector) =>
      selector === "#portal-list"
        ? { dataset: { csrf: "tok-9" } }
        : selector === '[data-warning-for="linkedin"]'
          ? warning
          : null,
    querySelectorAll: (selector) => (selector === 'input[name="portalIds"]' ? [occ, linkedin] : []),
  };
  return { document, occ, linkedin, warning };
}

describe("envoltura de las casillas de portales", () => {
  it("al marcar muestra el aviso del modelo y guarda la selección con el token CSRF", async () => {
    const p = page();
    const sent: { url: string; init: { method: string; headers: Record<string, string>; body: string } }[] =
      [];
    const started = startPortalToggles({
      document: p.document,
      fetch: async (url, init) => {
        sent.push({ url, init });
        return { ok: true };
      },
    });
    assert.equal(started, true);
    p.linkedin.checked = true;
    p.linkedin.fire();
    await flush();
    assert.equal(p.warning.hidden, false);
    assert.equal(p.warning.textContent, "Conecta Apify en Conectar para que LinkedIn aporte resultados.");
    assert.equal(sent[0]?.url, "/portals/selection");
    assert.equal(sent[0]?.init.method, "POST");
    assert.equal(sent[0]?.init.headers["x-csrf-token"], "tok-9");
    assert.equal(sent[0]?.init.headers.accept, "application/json");
    assert.equal(sent[0]?.init.body, "portalIds=occ&portalIds=linkedin");

    p.linkedin.checked = false;
    p.linkedin.fire();
    await flush();
    assert.equal(p.warning.hidden, true);
    assert.equal(sent[1]?.init.body, "portalIds=occ");
  });

  it("no hace nada si la página no tiene la lista de portales", () => {
    const started = startPortalToggles({
      document: { querySelector: () => null, querySelectorAll: () => [] },
      fetch: async () => assert.fail("no debe enviar"),
    });
    assert.equal(started, false);
  });
});

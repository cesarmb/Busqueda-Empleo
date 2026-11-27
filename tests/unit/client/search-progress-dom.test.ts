import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MinimalDocument, MinimalElement } from "../../../src/client/dom.js";
import { startSearchProgress } from "../../../src/client/search-progress.js";
import { flush } from "../../helpers/fakes.js";

function element(
  dataset: Record<string, string> = {},
  children: Record<string, MinimalElement> = {},
): MinimalElement {
  return {
    textContent: "",
    dataset,
    hidden: false,
    querySelector: (selector) => children[selector] ?? null,
  };
}

function fakePage() {
  const occState = element();
  const ctState = element();
  const status = element();
  const container = element(
    { progressUrl: "/search/s1/progress" },
    {
      '[data-portal="occ"] .state': occState,
      '[data-portal="computrabajo"] .state': ctState,
    },
  );
  const document: MinimalDocument = {
    querySelector: (selector) =>
      selector === "#search-progress" ? container : selector === "#search-status" ? status : null,
  };
  return { document, occState, ctState, status };
}

function scheduler() {
  const timers: { fn: () => void; ms: number }[] = [];
  return {
    timers,
    setTimeout: (fn: () => void, ms: number) => {
      timers.push({ fn, ms });
    },
    runNext: () => timers.shift()?.fn(),
  };
}

describe("envoltura del avance de búsqueda", () => {
  it("pinta lo que calcula el modelo y vuelve a consultar a los 3 s", async () => {
    const page = fakePage();
    const timer = scheduler();
    const urls: string[] = [];
    const started = startSearchProgress({
      document: page.document,
      fetch: async (url) => {
        urls.push(url);
        return {
          ok: true,
          json: async () => ({
            status: "running",
            portals: [
              { id: "occ", state: "failed", count: 0, error: "Bloqueado" },
              { id: "computrabajo", state: "running", count: 4 },
            ],
            rankingStatus: "none",
          }),
        };
      },
      setTimeout: timer.setTimeout,
      reload: () => assert.fail("no debe recargar todavía"),
    });
    assert.equal(started, true);
    assert.deepEqual(
      timer.timers.map((t) => t.ms),
      [0],
    );
    timer.runNext();
    await flush();
    assert.deepEqual(urls, ["/search/s1/progress"]);
    assert.equal(page.status.textContent, "En curso");
    assert.equal(page.occState.textContent, "falló: Bloqueado");
    assert.equal(page.ctState.textContent, "buscando… 4 encontradas");
    assert.deepEqual(
      timer.timers.map((t) => t.ms),
      [3_000],
    );
  });

  it("al llegar a un estado terminal deja de consultar y recarga para mostrar resultados", async () => {
    const page = fakePage();
    const timer = scheduler();
    let reloads = 0;
    startSearchProgress({
      document: page.document,
      fetch: async () => ({
        ok: true,
        json: async () => ({ status: "done", portals: [], rankingStatus: "none" }),
      }),
      setTimeout: timer.setTimeout,
      reload: () => {
        reloads += 1;
      },
    });
    timer.runNext();
    await flush();
    assert.equal(reloads, 1);
    assert.equal(timer.timers.length, 0);
  });

  it("si falla la red reintenta a los 3 s", async () => {
    const page = fakePage();
    const timer = scheduler();
    startSearchProgress({
      document: page.document,
      fetch: async () => {
        throw new Error("sin red");
      },
      setTimeout: timer.setTimeout,
      reload: () => {},
    });
    timer.runNext();
    await flush();
    assert.deepEqual(
      timer.timers.map((t) => t.ms),
      [3_000],
    );
  });

  it("no hace nada si la página no tiene el contenedor de avance", () => {
    const timer = scheduler();
    const started = startSearchProgress({
      document: { querySelector: () => null },
      fetch: async () => assert.fail("no debe consultar"),
      setTimeout: timer.setTimeout,
      reload: () => {},
    });
    assert.equal(started, false);
    assert.equal(timer.timers.length, 0);
  });
});

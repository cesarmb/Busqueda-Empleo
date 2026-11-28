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

function fakePage(shownResults = "0") {
  const newResults = element({}, {});
  newResults.hidden = true;
  const newResultsText = element();
  const occState = element();
  const ctState = element();
  const occTime = element();
  const status = element();
  const container = element(
    { progressUrl: "/search/s1/progress", shownResults },
    {
      '[data-portal="occ"] .state': occState,
      '[data-portal="computrabajo"] .state': ctState,
      '[data-portal="occ"] .time': occTime,
    },
  );
  const document: MinimalDocument = {
    querySelector: (selector) =>
      selector === "#search-progress"
        ? container
        : selector === "#search-status"
          ? status
          : selector === "#new-results"
            ? newResults
            : selector === "#new-results-text"
              ? newResultsText
              : null,
  };
  return { document, occState, ctState, occTime, status, newResults, newResultsText };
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
              {
                id: "occ",
                state: "failed",
                count: 0,
                error: "Bloqueado",
                finishedAt: "2026-11-28T02:03:37.458Z",
              },
              { id: "computrabajo", state: "running", count: 4 },
            ],
            rankingStatus: "none",
          }),
        };
      },
      setTimeout: timer.setTimeout,
      reload: () => assert.fail("no debe recargar todavía"),
    });
    const timeAfter = () => page.occTime.textContent;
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
    assert.equal(timeAfter(), "20:03:37", "la consola muestra la hora de México en que terminó");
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

  it("recarga en cuanto se guardan los primeros resultados, sin esperar a que terminen todos los portales", async () => {
    const page = fakePage("0");
    const timer = scheduler();
    let reloads = 0;
    startSearchProgress({
      document: page.document,
      fetch: async () => ({
        ok: true,
        json: async () => ({ status: "running", portals: [], rankingStatus: "none", results: 9 }),
      }),
      setTimeout: timer.setTimeout,
      reload: () => {
        reloads += 1;
      },
    });
    timer.runNext();
    await flush();
    assert.equal(reloads, 1);
  });

  it("si ya hay resultados en pantalla, avisa de los nuevos con un enlace en lugar de recargar", async () => {
    const page = fakePage("9");
    const timer = scheduler();
    startSearchProgress({
      document: page.document,
      fetch: async () => ({
        ok: true,
        json: async () => ({ status: "running", portals: [], rankingStatus: "none", results: 25 }),
      }),
      setTimeout: timer.setTimeout,
      reload: () => assert.fail("no debe recargar encima de lo que la persona está viendo"),
    });
    timer.runNext();
    await flush();
    assert.equal(page.newResults.hidden, false);
    assert.equal(page.newResultsText.textContent, "Mostrar 16 resultados nuevos");
    assert.deepEqual(
      timer.timers.map((t) => t.ms),
      [3_000],
    );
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

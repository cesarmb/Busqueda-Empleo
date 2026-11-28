import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describeProgress, isTerminal, POLL_INTERVAL_MS } from "../../../src/client/search-progress-model.js";

describe("modelo del avance de búsqueda", () => {
  it("consulta cada 3 s", () => {
    assert.equal(POLL_INTERVAL_MS, 3_000);
  });

  it("calcula el texto del estado y de cada portal", () => {
    const view = describeProgress({
      status: "running",
      portals: [
        { id: "occ", state: "failed", count: 0, error: "El portal bloqueó la consulta" },
        { id: "computrabajo", state: "running", count: 7 },
        { id: "hireline", state: "pending", count: 0 },
        { id: "michael_page", state: "ok", count: 3 },
      ],
      rankingStatus: "none",
    });
    assert.equal(view.statusText, "En curso");
    assert.equal(view.done, false);
    assert.deepEqual(view.portals, [
      { id: "occ", text: "falló: El portal bloqueó la consulta", time: "" },
      { id: "computrabajo", text: "buscando… 7 encontradas", time: "" },
      { id: "hireline", text: "en espera", time: "" },
      { id: "michael_page", text: "listo, 3 vacantes", time: "" },
    ]);
  });

  it("deja de consultar en estados terminales, salvo si el ranking sigue pendiente", () => {
    for (const s of ["done", "done_with_failures", "cancelled", "failed"])
      assert.equal(isTerminal(s), true, s);
    for (const s of ["queued", "running"]) assert.equal(isTerminal(s), false, s);
    assert.equal(describeProgress({ status: "done", portals: [], rankingStatus: "done" }).done, true);
    assert.equal(describeProgress({ status: "done", portals: [], rankingStatus: "pending" }).done, false);
  });

  it("muestra los primeros resultados en cuanto llegan y avisa de los nuevos sin recargar encima", () => {
    const first = describeProgress({ status: "running", portals: [], rankingStatus: "none", results: 12 }, 0);
    assert.deepEqual([first.showFirstResults, first.newResults], [true, 12]);
    const more = describeProgress({ status: "running", portals: [], rankingStatus: "none", results: 30 }, 12);
    assert.deepEqual([more.showFirstResults, more.newResults], [false, 18]);
    const none = describeProgress({ status: "running", portals: [], rankingStatus: "none", results: 0 }, 0);
    assert.deepEqual([none.showFirstResults, none.newResults], [false, 0]);
  });

  it("da la hora de México (HH:MM:SS) en que terminó cada portal; vacía mientras sigue", () => {
    const view = describeProgress({
      status: "running",
      portals: [
        { id: "indeed", state: "ok", count: 27, finishedAt: "2026-11-28T02:03:20.751Z" },
        { id: "linkedin", state: "running", count: 0 },
      ],
      rankingStatus: "none",
    });
    assert.deepEqual(
      view.portals.map((x) => x.time),
      ["20:03:20", ""],
    );
  });

  it("ignora respuestas mal formadas sin romperse", () => {
    const view = describeProgress({ nada: true });
    assert.equal(view.statusText, "");
    assert.deepEqual(view.portals, []);
    assert.equal(view.done, false);
  });
});

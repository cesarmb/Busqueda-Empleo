import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nodeRandom, systemClock, uuidIds } from "../../../src/adapters/system.js";

describe("adaptadores del sistema", () => {
  it("el reloj devuelve la hora actual y duerme el tiempo pedido", async () => {
    const before = Date.now();
    await systemClock.sleep(5);
    assert.ok(systemClock.now().getTime() - before >= 4);
  });

  it("dormir se cancela con AbortSignal", async () => {
    const controller = new AbortController();
    const pending = systemClock.sleep(10_000, controller.signal);
    controller.abort(new Error("cancelada"));
    await assert.rejects(pending, /cancelada/);
  });

  it("el azar entrega la cantidad de bytes pedida y enteros dentro del rango", () => {
    assert.equal(nodeRandom.bytes(32).length, 32);
    for (let i = 0; i < 100; i += 1) {
      const n = nodeRandom.int(500, 700);
      assert.ok(n >= 500 && n <= 700);
    }
  });

  it("los identificadores son UUID distintos", () => {
    const a = uuidIds.next();
    assert.match(a, /^[0-9a-f-]{36}$/);
    assert.notEqual(a, uuidIds.next());
  });
});

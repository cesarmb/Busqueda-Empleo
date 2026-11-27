import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FAILING_STREAK,
  HEALTH_WINDOW_DAYS,
  type HealthEvent,
  isFailing,
  summarizeHealth,
} from "../../../src/domain/portal-health.js";

const ok = (at: string): HealthEvent => ({ occurredAt: at, ok: true, errorMessage: null });
const bad = (at: string, message = "El portal no respondió a tiempo"): HealthEvent => ({
  occurredAt: at,
  ok: false,
  errorMessage: message,
});

describe("salud de portal", () => {
  it("agrega consultas correctas y fallidas, la última correcta y el último error con fecha", () => {
    assert.equal(HEALTH_WINDOW_DAYS, 7);
    const events = [
      ok("2026-11-21T10:00:00.000Z"),
      bad("2026-11-22T10:00:00.000Z", "El portal cambió la estructura de su página"),
      ok("2026-11-25T10:00:00.000Z"),
      bad("2026-11-26T10:00:00.000Z"),
    ];
    assert.deepEqual(summarizeHealth(events, events.slice(-FAILING_STREAK)), {
      okCount: 2,
      failedCount: 2,
      lastOkAt: "2026-11-25T10:00:00.000Z",
      lastError: { message: "El portal no respondió a tiempo", at: "2026-11-26T10:00:00.000Z" },
      failing: false,
    });
  });

  it("sin consultas en la ventana no hay fechas ni error", () => {
    assert.deepEqual(summarizeHealth([], []), {
      okCount: 0,
      failedCount: 0,
      lastOkAt: null,
      lastError: null,
      failing: false,
    });
  });

  it("el orden de los eventos no importa", () => {
    const events = [
      bad("2026-11-26T10:00:00.000Z"),
      ok("2026-11-20T10:00:00.000Z"),
      ok("2026-11-24T10:00:00.000Z"),
    ];
    const summary = summarizeHealth(events, []);
    assert.equal(summary.lastOkAt, "2026-11-24T10:00:00.000Z");
    assert.equal(summary.lastError?.at, "2026-11-26T10:00:00.000Z");
  });

  it("'con fallas' solo cuando las 3 consultas más recientes fallaron", () => {
    assert.equal(FAILING_STREAK, 3);
    const three = [bad("2026-11-24T00:00:00Z"), bad("2026-11-25T00:00:00Z"), bad("2026-11-26T00:00:00Z")];
    assert.equal(isFailing(three), true);
    assert.equal(isFailing(three.slice(1)), false, "con menos de 3 consultas no se marca");
    assert.equal(isFailing([...three.slice(1), ok("2026-11-26T01:00:00Z")]), false);
    assert.equal(summarizeHealth(three, three).failing, true);
  });

  it("un error sin texto se describe en lenguaje claro", () => {
    const summary = summarizeHealth(
      [{ occurredAt: "2026-11-26T00:00:00Z", ok: false, errorMessage: null }],
      [],
    );
    assert.equal(summary.lastError?.message, "Error sin descripción");
  });
});

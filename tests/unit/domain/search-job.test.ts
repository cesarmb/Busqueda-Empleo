import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canStartAnother,
  canTransition,
  finalStatus,
  isTerminal,
  MAX_ACTIVE_PER_USER,
} from "../../../src/domain/search-job.js";

describe("máquina de estados de la búsqueda", () => {
  it("permite queued→running y de running a los finales", () => {
    assert.equal(canTransition("queued", "running"), true);
    for (const to of ["done", "done_with_failures", "failed"] as const) {
      assert.equal(canTransition("running", to), true, to);
    }
  });

  it("solo queued o running se pueden cancelar", () => {
    assert.equal(canTransition("queued", "cancelled"), true);
    assert.equal(canTransition("running", "cancelled"), true);
    assert.equal(canTransition("done", "cancelled"), false);
  });

  it("los estados finales no cambian", () => {
    for (const from of ["done", "done_with_failures", "failed", "cancelled"] as const) {
      assert.equal(isTerminal(from), true);
      assert.equal(canTransition(from, "running"), false);
    }
    assert.equal(canTransition("queued", "done"), false, "no salta de queued a done");
  });

  it("estado final según los portales", () => {
    assert.equal(finalStatus([{ ok: true }, { ok: true }]), "done");
    assert.equal(finalStatus([{ ok: true }, { ok: false }]), "done_with_failures");
    assert.equal(finalStatus([{ ok: false }, { ok: false }]), "failed");
    assert.equal(finalStatus([]), "failed");
  });

  it("como máximo 2 búsquedas en curso por usuario", () => {
    assert.equal(MAX_ACTIVE_PER_USER, 2);
    assert.equal(canStartAnother(0), true);
    assert.equal(canStartAnother(1), true);
    assert.equal(canStartAnother(2), false);
  });
});

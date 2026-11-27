import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adminSetup } from "../helpers/admin.js";

describe("auditoría de administración", () => {
  it("registra altas, cambios de secciones y de rol, bajas, reactivaciones y eliminaciones con actor, objetivo y fecha", async () => {
    const w = adminSetup();
    await w.http.post("/admin/users", { email: "ana@b.mx", name: "Ana Pérez", role: "user" });
    const ana = w.users.findByEmail("ana@b.mx");
    assert.ok(ana);
    await w.http.post(`/admin/users/${ana.id}/sections`, { sections: ["home", "search"] });
    await w.http.post(`/admin/users/${ana.id}/role`, { role: "admin" });
    await w.http.post(`/admin/users/${ana.id}/deactivate`);
    await w.http.post(`/admin/users/${ana.id}/reactivate`);
    await w.http.post(`/admin/users/${ana.id}/erase`, { confirm: "ana@b.mx" });

    const entries = w.audit.list().reverse();
    assert.deepEqual(
      entries.map((e) => e.action),
      [
        "user_created",
        "sections_changed",
        "role_changed",
        "user_deactivated",
        "user_reactivated",
        "user_erased",
      ],
    );
    for (const e of entries) {
      assert.equal(e.actorUserId, w.admin.id);
      assert.equal(e.target, ana.id);
      assert.match(e.occurredAt, /^\d{4}-\d{2}-\d{2}T/);
      const details = JSON.stringify(e.details);
      assert.doesNotMatch(details, /ana@b\.mx|Ana Pérez/, "sin datos personales en details");
    }
    assert.deepEqual(entries[1]?.details, { sections: ["home", "search"] });
    assert.deepEqual(entries[2]?.details, { from: "user", to: "admin" });
  });

  it("una acción rechazada no queda en la auditoría", async () => {
    const w = adminSetup();
    await w.http.post(`/admin/users/${w.admin.id}/deactivate`);
    assert.equal(w.audit.list().length, 0);
  });
});

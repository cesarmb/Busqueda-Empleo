import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canTransition,
  type UserSummary,
  validateNewUser,
  wouldLeaveNoActiveAdmin,
} from "../../../src/domain/users.js";

describe("validateNewUser", () => {
  it("normaliza el correo a minúsculas y recorta el nombre", () => {
    assert.deepEqual(validateNewUser({ email: " Ana@Example.COM ", name: "  Ana  ", role: "user" }), {
      ok: true,
      value: { email: "ana@example.com", name: "Ana", role: "user" },
    });
  });

  it("exige correo", () => {
    const r = validateNewUser({ email: "", name: "Ana", role: "user" });
    assert.equal(r.ok, false);
    assert.match(r.ok ? "" : r.error, /correo/i);
  });

  it("rechaza un correo sin formato válido", () => {
    assert.equal(validateNewUser({ email: "ana", name: "Ana", role: "user" }).ok, false);
  });

  it("exige un nombre de 1 a 100 caracteres", () => {
    assert.equal(validateNewUser({ email: "a@b.mx", name: "", role: "user" }).ok, false);
    assert.equal(validateNewUser({ email: "a@b.mx", name: "x".repeat(101), role: "user" }).ok, false);
    assert.equal(validateNewUser({ email: "a@b.mx", name: "x".repeat(100), role: "user" }).ok, true);
  });

  it("solo acepta los roles user y admin", () => {
    assert.equal(validateNewUser({ email: "a@b.mx", name: "A", role: "root" }).ok, false);
    assert.equal(validateNewUser({ email: "a@b.mx", name: "A", role: "admin" }).ok, true);
  });
});

describe("transiciones de estado", () => {
  it("permite active→deactivated y deactivated→active", () => {
    assert.equal(canTransition("active", "deactivated"), true);
    assert.equal(canTransition("deactivated", "active"), true);
  });

  it("permite llegar a erased desde active o deactivated", () => {
    assert.equal(canTransition("active", "erased"), true);
    assert.equal(canTransition("deactivated", "erased"), true);
  });

  it("erased es terminal", () => {
    assert.equal(canTransition("erased", "active"), false);
    assert.equal(canTransition("erased", "deactivated"), false);
  });

  it("no hay transición a sí mismo", () => {
    assert.equal(canTransition("active", "active"), false);
  });
});

describe("siempre queda al menos un administrador activo", () => {
  const users: UserSummary[] = [
    { id: "a1", role: "admin", status: "active" },
    { id: "u1", role: "user", status: "active" },
    { id: "a2", role: "admin", status: "deactivated" },
  ];

  it("detecta que dar de baja al único admin activo lo dejaría sin administradores", () => {
    assert.equal(wouldLeaveNoActiveAdmin(users, { id: "a1", status: "deactivated" }), true);
    assert.equal(wouldLeaveNoActiveAdmin(users, { id: "a1", status: "erased" }), true);
  });

  it("detecta que quitarle el rol al único admin activo lo dejaría sin administradores", () => {
    assert.equal(wouldLeaveNoActiveAdmin(users, { id: "a1", role: "user" }), true);
  });

  it("permite cambios cuando hay otro admin activo", () => {
    const two: UserSummary[] = [...users, { id: "a3", role: "admin", status: "active" }];
    assert.equal(wouldLeaveNoActiveAdmin(two, { id: "a1", status: "deactivated" }), false);
  });

  it("cambios a otros usuarios no afectan", () => {
    assert.equal(wouldLeaveNoActiveAdmin(users, { id: "u1", status: "deactivated" }), false);
  });
});

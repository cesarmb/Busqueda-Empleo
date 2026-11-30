import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { seedAdmin } from "../../src/storage/seed.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, SequentialIdGenerator } from "../helpers/fakes.js";

describe("sembrado del administrador", () => {
  it("crea el administrador si no existe", () => {
    const users = createUsersRepo(freshDb(), new FakeClock(), new SequentialIdGenerator());
    seedAdmin(users, "root@example.com");
    const admin = users.findByEmail("root@example.com");
    assert.equal(admin?.role, "admin");
    assert.equal(admin?.status, "active");
    assert.equal(users.sections(admin?.id ?? "").length, 8);
  });

  it("no duplica al correr dos veces", () => {
    const users = createUsersRepo(freshDb(), new FakeClock(), new SequentialIdGenerator());
    seedAdmin(users, "root@example.com");
    seedAdmin(users, "root@example.com");
    assert.equal(users.summaries().length, 1);
  });

  it("reactiva y restaura el rol y las secciones si alguien los cambió", () => {
    const users = createUsersRepo(freshDb(), new FakeClock(), new SequentialIdGenerator());
    seedAdmin(users, "root@example.com");
    const id = users.findByEmail("root@example.com")?.id ?? "";
    users.setRole(id, "user");
    users.setSections(id, ["home"]);
    users.setStatus(id, "deactivated");
    seedAdmin(users, "root@example.com");
    const admin = users.findById(id);
    assert.equal(admin?.role, "admin");
    assert.equal(admin?.status, "active");
    assert.equal(users.sections(id).length, 8);
  });
});

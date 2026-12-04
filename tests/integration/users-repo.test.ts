import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAuditRepo } from "../../src/storage/repositories/audit.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, SequentialIdGenerator } from "../helpers/fakes.js";

function setup() {
  const db = freshDb();
  const clock = new FakeClock();
  const ids = new SequentialIdGenerator("u");
  const audit = createAuditRepo(db, clock, new SequentialIdGenerator("a"));
  const users = createUsersRepo(db, clock, ids);
  return { db, clock, audit, users };
}

describe("repositorio de usuarios", () => {
  it("crea un usuario con el correo en minúsculas y el máximo de secciones del rol", () => {
    const { users } = setup();
    const u = users.create({ email: "Ana@Example.com", name: "Ana", role: "user" });
    assert.equal(u.email, "ana@example.com");
    assert.equal(u.status, "active");
    assert.deepEqual(users.sections(u.id), ["home", "search", "portals", "connect", "linkedin"]);
  });

  it("005: una cuenta nueva recibe los portales activos elegidos de inicio, sin Google Empleos", () => {
    const { db, users } = setup();
    const u = users.create({ email: "nueva@example.com", name: "Nueva", role: "user" });
    const portals = db
      .prepare("SELECT portal_id FROM user_portal_selection WHERE user_id = ? ORDER BY portal_id")
      .all(u.id)
      .map((r) => String(r.portal_id));
    assert.deepEqual(portals, ["computrabajo", "hireline", "indeed", "linkedin", "michael_page", "occ"]);
  });

  it("un administrador nuevo recibe las ocho secciones (003 suma Publicar en LinkedIn)", () => {
    const { users } = setup();
    const u = users.create({ email: "root@example.com", name: "Root", role: "admin" });
    assert.equal(users.sections(u.id).length, 8);
  });

  it("rechaza un correo repetido aunque cambien las mayúsculas", () => {
    const { users } = setup();
    users.create({ email: "ana@example.com", name: "Ana", role: "user" });
    assert.throws(() => users.create({ email: "ANA@example.com", name: "Otra", role: "user" }), /existe/);
  });

  it("busca por correo sin distinguir mayúsculas y por id", () => {
    const { users } = setup();
    const u = users.create({ email: "ana@example.com", name: "Ana", role: "user" });
    assert.equal(users.findByEmail("ANA@example.com")?.id, u.id);
    assert.equal(users.findById(u.id)?.email, "ana@example.com");
    assert.equal(users.findByEmail("nadie@example.com"), undefined);
  });

  it("persiste el cambio de estado y la fecha de baja", () => {
    const { users } = setup();
    const u = users.create({ email: "ana@example.com", name: "Ana", role: "user" });
    users.setStatus(u.id, "deactivated");
    const after = users.findById(u.id);
    assert.equal(after?.status, "deactivated");
    assert.ok(after?.deactivatedAt);
    users.setStatus(u.id, "active");
    assert.equal(users.findById(u.id)?.deactivatedAt, null);
  });

  it("guarda secciones y las lista en orden del menú", () => {
    const { users } = setup();
    const u = users.create({ email: "ana@example.com", name: "Ana", role: "user" });
    users.setSections(u.id, ["search", "home"]);
    assert.deepEqual(users.sections(u.id), ["home", "search"]);
  });

  it("cambia el rol y lista resúmenes para la regla del último administrador", () => {
    const { users } = setup();
    const a = users.create({ email: "a@example.com", name: "A", role: "admin" });
    users.create({ email: "b@example.com", name: "B", role: "user" });
    users.setRole(a.id, "user");
    assert.deepEqual(
      users.summaries().map((s) => [s.role, s.status]),
      [
        ["user", "active"],
        ["user", "active"],
      ],
    );
  });
});

describe("repositorio de auditoría", () => {
  it("registra actor, acción, objetivo, fecha y detalles", () => {
    const { audit, clock } = setup();
    audit.record({
      actorUserId: "admin-1",
      action: "user_created",
      target: "u-9",
      details: { role: "user" },
    });
    const [entry] = audit.list();
    assert.equal(entry?.actorUserId, "admin-1");
    assert.equal(entry?.action, "user_created");
    assert.equal(entry?.target, "u-9");
    assert.equal(entry?.occurredAt, clock.now().toISOString());
    assert.deepEqual(entry?.details, { role: "user" });
  });

  it("quita datos personales de los detalles", () => {
    const { audit } = setup();
    audit.record({
      actorUserId: null,
      action: "user_created",
      target: "u-1",
      details: { note: "ana@example.com" },
    });
    assert.deepEqual(audit.list()[0]?.details, { note: "[correo]" });
  });
});

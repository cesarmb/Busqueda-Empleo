import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { createAuditRepo } from "../../src/storage/repositories/audit.js";
import { createConnectionsRepo } from "../../src/storage/repositories/connections.js";
import { createHealthRepo } from "../../src/storage/repositories/health.js";
import { createPortalsRepo } from "../../src/storage/repositories/portals.js";
import { createSearchesRepo } from "../../src/storage/repositories/searches.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { registerAdminPortalsRoutes } from "../../src/web/handlers/admin-portals.js";
import { registerPortalsRoutes } from "../../src/web/handlers/portals.js";
import { createRouter } from "../../src/web/router.js";
import { createSessionStore, SESSION_COOKIE } from "../../src/web/session.js";
import { forbiddenPage } from "../../src/web/views/forbidden.js";
import { FILTERS } from "../helpers/admin.js";
import { appRequest, cookieFrom } from "../helpers/app.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

const DAY = 86_400_000;

function setup() {
  const db = freshDb();
  const clock = new FakeClock("2026-11-27T18:00:00.000Z");
  const random = new FakeRandom();
  const ids = new SequentialIdGenerator();
  const users = createUsersRepo(db, clock, ids);
  const sessions = createSessionStore({ db, clock, random, users, secureCookies: false });
  const portals = createPortalsRepo(db);
  const health = createHealthRepo(db, clock, ids);
  const audit = createAuditRepo(db, clock, ids);
  const router = createRouter({
    resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
    forbidden: forbiddenPage,
  });
  registerAdminPortalsRoutes(router, { portals, health, audit });
  registerPortalsRoutes(router, {
    portals,
    health,
    connections: createConnectionsRepo(db, clock, ids, createCipher(Buffer.alloc(32, 2), random)),
    unavailable: new Map(),
  });
  const admin = users.create({ email: "admin@b.mx", name: "Admin", role: "admin" });
  const ana = users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
  const as = (userId: string) => {
    const s = sessions.create(userId);
    return {
      get: (path: string) => router.handle(appRequest("GET", path, { cookie: cookieFrom(s.setCookie) })),
      post: (path: string) =>
        router.handle(
          appRequest("POST", path, { cookie: cookieFrom(s.setCookie), form: { _csrf: s.csrfToken } }),
        ),
    };
  };
  return {
    db,
    clock,
    portals,
    health,
    audit,
    users,
    admin,
    ana,
    adminHttp: as(admin.id),
    anaHttp: as(ana.id),
  };
}

describe("administrar portales", () => {
  it("lista solo el catálogo cerrado, sin opción de registrar un portal nuevo; solo la ve quien tiene la sección", async () => {
    const w = setup();
    const res = await w.adminHttp.get("/admin/portals");
    assert.equal(res.status, 200);
    const body = String(res.body);
    for (const name of ["OCC", "Hireline", "Indeed", "Michael Page", "Computrabajo", "LinkedIn"]) {
      assert.match(body, new RegExp(name));
    }
    assert.doesNotMatch(body, /name="url"|Registrar portal|Agregar portal nuevo/i);
    assert.equal((await w.anaHttp.get("/admin/portals")).status, 403);
    assert.equal((await w.adminHttp.post("/admin/portals/monster/toggle")).status, 404);
  });

  it("desactivar oculta el portal a todos y lo excluye de búsquedas sin borrar su historial", async () => {
    const w = setup();
    w.health.record("hireline", true, null);
    const res = await w.adminHttp.post("/admin/portals/hireline/toggle");
    assert.equal(res.status, 303);
    assert.equal(w.portals.isActive("hireline"), false);
    assert.doesNotMatch(String((await w.anaHttp.get("/portals")).body), /Hireline/);
    assert.ok(!w.portals.selectionFor(w.ana.id).includes("hireline"));
    const panel = String((await w.adminHttp.get("/admin/portals")).body);
    assert.match(panel, /Inactivo/);
    const events = w.db
      .prepare("SELECT COUNT(*) AS n FROM portal_health_events WHERE portal_id = 'hireline'")
      .get();
    assert.equal(Number(events?.n), 1, "el historial se conserva");
  });

  it("reactivarlo no lo marca para nadie", async () => {
    const w = setup();
    await w.adminHttp.post("/admin/portals/hireline/toggle");
    await w.adminHttp.post("/admin/portals/hireline/toggle");
    assert.equal(w.portals.isActive("hireline"), true);
    assert.ok(!w.portals.selectionFor(w.ana.id).includes("hireline"));
    assert.match(String((await w.anaHttp.get("/portals")).body), /Hireline/, "vuelve a aparecer, sin marcar");
  });

  it("el panel muestra la salud de los últimos 7 días y marca 'con fallas' sin desactivar el portal", async () => {
    const w = setup();
    w.clock.advance(-10 * DAY);
    w.health.record("occ", true, null); // fuera de la ventana
    w.clock.advance(5 * DAY);
    w.health.record("occ", true, null);
    w.clock.advance(1 * DAY);
    w.health.record("occ", false, "El portal bloqueó la consulta (verificación anti-bots o acceso denegado)");
    w.health.record("occ", false, "El portal no respondió a tiempo");
    w.clock.advance(4 * DAY);
    w.health.record("occ", false, "El portal no respondió a tiempo");
    const body = String((await w.adminHttp.get("/admin/portals")).body);
    const occ = /<tr data-portal="occ">[\s\S]*?<\/tr>/.exec(body)?.[0] ?? "";
    assert.match(occ, /<td class="ok">1<\/td>/);
    assert.match(occ, /<td class="failed">3<\/td>/);
    assert.match(occ, /2026-11-22/, "fecha de la última correcta");
    assert.match(occ, /El portal no respondió a tiempo/);
    assert.match(occ, /2026-11-27/, "fecha del último error");
    assert.match(occ, /con fallas/);
    assert.equal(w.portals.isActive("occ"), true, "nunca se desactiva solo");
    assert.match(String((await w.anaHttp.get("/portals")).body), /con fallas/, "también en Portales");
  });

  it("el panel no muestra correos, filtros ni resultados de los usuarios", async () => {
    const w = setup();
    const searches = createSearchesRepo(w.db, w.clock, new SequentialIdGenerator("s"));
    searches.create({
      userId: w.ana.id,
      filters: { ...FILTERS, topics: ["tema-secreto"] },
      portals: ["occ"],
      withRanking: false,
    });
    w.health.record("occ", false, "El portal no respondió a tiempo");
    const res = await w.adminHttp.get("/admin/portals");
    const main = /<main[\s\S]*<\/main>/.exec(String(res.body))?.[0] ?? "";
    assert.doesNotMatch(main, /ana@b\.mx|admin@b\.mx|tema-secreto/);
  });

  it("cada activación y desactivación queda en la auditoría", async () => {
    const w = setup();
    await w.adminHttp.post("/admin/portals/indeed/toggle");
    await w.adminHttp.post("/admin/portals/indeed/toggle");
    const entries = w.audit.list().reverse();
    assert.deepEqual(
      entries.map((e) => [e.action, e.target, e.actorUserId]),
      [
        ["portal_deactivated", "indeed", w.admin.id],
        ["portal_activated", "indeed", w.admin.id],
      ],
    );
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import type { PortalId } from "../../src/domain/vacancy.js";
import { createConnectionsRepo } from "../../src/storage/repositories/connections.js";
import { createHealthRepo } from "../../src/storage/repositories/health.js";
import { createPortalsRepo } from "../../src/storage/repositories/portals.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { registerPortalsRoutes } from "../../src/web/handlers/portals.js";
import { createRouter } from "../../src/web/router.js";
import { createSessionStore, SESSION_COOKIE } from "../../src/web/session.js";
import { appRequest, cookieFrom } from "../helpers/app.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

function setup(unavailable: ReadonlyMap<PortalId, string> = new Map()) {
  const db = freshDb();
  const clock = new FakeClock();
  const random = new FakeRandom();
  const ids = new SequentialIdGenerator();
  const users = createUsersRepo(db, clock, ids);
  const sessions = createSessionStore({ db, clock, random, users, secureCookies: false });
  const portals = createPortalsRepo(db);
  const health = createHealthRepo(db, clock, ids);
  const connections = createConnectionsRepo(db, clock, ids, createCipher(Buffer.alloc(32, 2), random));
  const router = createRouter({
    resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
  });
  registerPortalsRoutes(router, { portals, health, connections, unavailable });
  const user = users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
  const login = () => {
    const s = sessions.create(user.id);
    return { cookie: cookieFrom(s.setCookie), csrf: s.csrfToken };
  };
  return { db, router, portals, health, connections, userId: user.id, login };
}

function checkbox(body: string, id: string): string {
  return new RegExp(`<input[^>]*value="${id}"[^>]*>`).exec(body)?.[0] ?? "";
}

describe("Portales", () => {
  it("un usuario nuevo empieza con todos los portales activos seleccionados, salvo Google Empleos", async () => {
    const { router, portals, userId, login } = setup();
    assert.deepEqual(portals.selectionFor(userId), [
      "occ",
      "hireline",
      "indeed",
      "michael_page",
      "computrabajo",
      "linkedin",
    ]);
    const body = String((await router.handle(appRequest("GET", "/portals", login()))).body);
    for (const id of ["occ", "hireline", "computrabajo"]) assert.match(checkbox(body, id), /checked/, id);
  });

  it("lista solo los portales activos; uno desactivado no aparece ni se guarda", async () => {
    const { router, db, portals, userId, login } = setup();
    db.prepare("UPDATE portals SET active = 0 WHERE id = 'hireline'").run();
    const who = login();
    const body = String((await router.handle(appRequest("GET", "/portals", who))).body);
    assert.equal(checkbox(body, "hireline"), "");
    assert.doesNotMatch(body, /Hireline/);
    await router.handle(
      appRequest("POST", "/portals/selection", {
        cookie: who.cookie,
        form: { _csrf: who.csrf, portalIds: "hireline" },
      }),
    );
    assert.deepEqual(portals.selectionFor(userId), []);
  });

  it("POST /portals/selection guarda la selección y se conserva en otra sesión", async () => {
    const { router, portals, userId, login } = setup();
    const who = login();
    const form = new URLSearchParams([
      ["_csrf", who.csrf],
      ["portalIds", "occ"],
      ["portalIds", "computrabajo"],
      ["portalIds", "inventado"],
    ]);
    const req = { ...appRequest("POST", "/portals/selection", { cookie: who.cookie }), form };
    const res = await router.handle(req);
    assert.equal(res.status, 303);
    assert.equal(res.headers.location, "/portals?saved=1");
    assert.deepEqual(portals.selectionFor(userId), ["occ", "computrabajo"]);

    const body = String((await router.handle(appRequest("GET", "/portals", login()))).body);
    assert.match(checkbox(body, "occ"), /checked/);
    assert.doesNotMatch(checkbox(body, "linkedin"), /checked/);
  });

  it("muestra si el portal requiere conexión y si está activa, y avisa al marcarlo sin ella", async () => {
    const { router, connections, userId, login } = setup();
    const who = login();
    let body = String((await router.handle(appRequest("GET", "/portals", who))).body);
    assert.match(body, /LinkedIn[\s\S]*?Requiere Apify[\s\S]*?sin conectar/);
    assert.match(body, /Conecta Apify en <a href="\/connect">Conectar<\/a>/);

    // Con fetch (JSON) responde los avisos para mostrarlos sin recargar.
    const res = await router.handle(
      appRequest("POST", "/portals/selection", {
        cookie: who.cookie,
        form: { portalIds: "linkedin" },
        headers: { accept: "application/json", "x-csrf-token": who.csrf },
      }),
    );
    assert.equal(res.status, 200);
    const json = JSON.parse(String(res.body));
    assert.deepEqual(json.selection, ["linkedin"]);
    assert.match(json.warnings[0], /Apify/);

    connections.saveSecret(userId, "apify", "apify_api_token_1234");
    body = String((await router.handle(appRequest("GET", "/portals", who))).body);
    assert.match(body, /LinkedIn[\s\S]*?Requiere Apify[\s\S]*?conectada/);
    assert.doesNotMatch(body, /Conecta Apify en/);
  });

  it("marca 'con fallas' cuando las 3 consultas más recientes fallaron", async () => {
    const { router, health, login } = setup();
    health.record("occ", true, null);
    for (let i = 0; i < 3; i += 1) health.record("occ", false, "Bloqueado");
    health.record("computrabajo", false, "x");
    health.record("computrabajo", true, null);
    const body = String((await router.handle(appRequest("GET", "/portals", login()))).body);
    assert.match(body, /OCC[\s\S]*?con fallas/);
    assert.doesNotMatch(body, /Computrabajo[^<]*<\/[^>]+>[^<]*con fallas/);
  });

  it("un portal no disponible se muestra con su motivo y su casilla deshabilitada", async () => {
    const { router, login } = setup(new Map([["indeed", "Llega con la conexión de Apify"]]));
    const body = String((await router.handle(appRequest("GET", "/portals", login()))).body);
    assert.match(body, /Indeed[\s\S]*?No disponible: Llega con la conexión de Apify/);
    assert.match(checkbox(body, "indeed"), /disabled/);
    assert.doesNotMatch(body, /para que Indeed aporte/, "un portal no disponible no pide conectarse");
  });

  it("005: Google Empleos aparece con su descripción y Apify, sin marcar; sin Apify se comporta como LinkedIn", async () => {
    const { router, portals, userId, login } = setup();
    assert.ok(!portals.selectionFor(userId).includes("google_jobs"), "no queda elegido de inicio");
    const who = login();
    const body = String((await router.handle(appRequest("GET", "/portals", who))).body);
    const box = checkbox(body, "google_jobs");
    assert.ok(box !== "", "tiene su casilla");
    assert.doesNotMatch(box, /checked/);
    assert.match(box, /data-requires-connection="Apify"/);
    assert.match(body, /<strong>Google Empleos<\/strong>/);
    assert.match(body, /Vacantes de JobLeads y otras bolsas que reúne Google\./);
    const saved = await router.handle(
      appRequest("POST", "/portals/selection", {
        cookie: who.cookie,
        form: { _csrf: who.csrf, portalIds: "google_jobs" },
      }),
    );
    assert.ok(saved.status < 400, "se puede marcar aunque falte Apify");
    assert.ok(portals.selectionFor(userId).includes("google_jobs"));
    const after = String((await router.handle(appRequest("GET", "/portals", login()))).body);
    assert.match(
      after,
      /Conecta Apify en <a href="\/connect">Conectar<\/a> para que Google Empleos aporte resultados\./,
    );
  });
});

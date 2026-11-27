import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { createOAuthStatesRepo } from "../../src/storage/repositories/oauth-states.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { registerAuthRoutes } from "../../src/web/handlers/auth.js";
import { registerHomeRoutes } from "../../src/web/handlers/home.js";
import { createRouter } from "../../src/web/router.js";
import { createSessionStore, IDLE_TIMEOUT_MS, SESSION_COOKIE } from "../../src/web/session.js";
import { forbiddenPage } from "../../src/web/views/forbidden.js";
import { appRequest, cookieFrom } from "../helpers/app.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

function setup() {
  const db = freshDb();
  const clock = new FakeClock();
  const random = new FakeRandom();
  const users = createUsersRepo(db, clock, new SequentialIdGenerator("u"));
  const sessions = createSessionStore({ db, clock, random, users, secureCookies: false });
  const router = createRouter({
    resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
    forbidden: forbiddenPage,
  });
  registerAuthRoutes(router, {
    google: {
      authorizationUrl: () => new URL("https://accounts.google.com/"),
      emailFromCode: async () => null,
    },
    states: createOAuthStatesRepo(db, clock, createCipher(Buffer.alloc(32, 1), random)),
    users,
    sessions,
    random,
  });
  registerHomeRoutes(router);
  router.get("/search", "search", () => ({ status: 200, headers: {}, body: "buscar" }));
  router.get("/admin/users", "admin_users", () => ({ status: 200, headers: {}, body: "LISTA SECRETA" }));

  function login(role: "user" | "admin" = "user") {
    const user = users.create({ email: `${role}@b.mx`, name: role === "user" ? "Ana" : "Admin", role });
    const s = sessions.create(user.id);
    return { cookie: cookieFrom(s.setCookie), csrf: s.csrfToken };
  }
  return { router, clock, login };
}

describe("acceso y sesión", () => {
  it("Home muestra la bienvenida con el nombre y el menú lateral", async () => {
    const { router, login } = setup();
    const ana = login();
    const res = await router.handle(appRequest("GET", "/", { cookie: ana.cookie }));
    assert.equal(res.status, 200);
    const body = String(res.body);
    assert.match(body, /Bienvenida, Ana|Te damos la bienvenida, Ana/);
    assert.match(body, /<nav class="sidebar"/);
    assert.doesNotMatch(body, /Administrar usuarios/);
  });

  it("POST /logout invalida la sesión y después cualquier sección pide iniciar sesión", async () => {
    const { router, login } = setup();
    const ana = login();
    const res = await router.handle(
      appRequest("POST", "/logout", { cookie: ana.cookie, form: { _csrf: ana.csrf } }),
    );
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, "/login");
    assert.match(res.headers["set-cookie"] ?? "", /Max-Age=0/);
    for (const path of ["/", "/search"]) {
      const after = await router.handle(appRequest("GET", path, { cookie: ana.cookie }));
      assert.equal(after.status, 302, path);
      assert.equal(after.headers.location, "/login");
    }
  });

  it("cerrar sesión exige el token CSRF", async () => {
    const { router, login } = setup();
    const ana = login();
    const res = await router.handle(
      appRequest("POST", "/logout", { cookie: ana.cookie, form: { _csrf: "otro" } }),
    );
    assert.equal(res.status, 403);
    const still = await router.handle(appRequest("GET", "/search", { cookie: ana.cookie }));
    assert.equal(still.status, 200);
  });

  it("una sección sin permiso abierta por URL responde 403 sin su contenido", async () => {
    const { router, login } = setup();
    const ana = login();
    const res = await router.handle(appRequest("GET", "/admin/users", { cookie: ana.cookie }));
    assert.equal(res.status, 403);
    assert.match(String(res.body), /Sin acceso/);
    assert.doesNotMatch(String(res.body), /LISTA SECRETA/);
    const admin = login("admin");
    const ok = await router.handle(appRequest("GET", "/admin/users", { cookie: admin.cookie }));
    assert.equal(ok.status, 200);
  });

  it("tras 30 minutos sin actividad pide iniciar sesión otra vez", async () => {
    const { router, clock, login } = setup();
    const ana = login();
    clock.advance(IDLE_TIMEOUT_MS - 1_000);
    assert.equal((await router.handle(appRequest("GET", "/", { cookie: ana.cookie }))).status, 200);
    clock.advance(IDLE_TIMEOUT_MS + 1_000);
    const res = await router.handle(appRequest("GET", "/", { cookie: ana.cookie }));
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, "/login");
  });
});

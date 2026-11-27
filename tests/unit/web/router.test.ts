import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Section } from "../../../src/domain/permissions.js";
import { type AppRequest, createRouter, type SessionContext } from "../../../src/web/router.js";

function request(method: string, path: string, extra: Partial<AppRequest> = {}): AppRequest {
  return {
    method,
    url: new URL(`http://localhost${path}`),
    headers: new Map(),
    cookies: new Map(),
    form: new URLSearchParams(),
    rawBody: new Uint8Array(),
    ...extra,
  };
}

function session(sections: Section[], csrfToken = "csrf-ok"): SessionContext {
  return {
    user: { id: "u1", name: "Ana", email: "ana@example.com", role: "user" },
    sections,
    csrfToken,
  };
}

function setup(current: SessionContext | null) {
  const router = createRouter({ resolveSession: () => current });
  router.get("/login", "public", () => ({ status: 200, headers: {}, body: "login" }));
  router.get("/", "home", () => ({ status: 200, headers: {}, body: "home" }));
  router.get("/search/:id", "search", (ctx) => ({ status: 200, headers: {}, body: `id=${ctx.params.id}` }));
  router.post("/search", "search", () => ({ status: 201, headers: {}, body: "creada" }));
  router.post("/logout", "any", () => ({ status: 302, headers: { location: "/login" }, body: "" }));
  return router;
}

describe("enrutador", () => {
  it("las rutas públicas no exigen sesión", async () => {
    const res = await setup(null).handle(request("GET", "/login"));
    assert.equal(res.status, 200);
  });

  it("sin sesión redirige a /login", async () => {
    const res = await setup(null).handle(request("GET", "/"));
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, "/login");
  });

  it("sin la sección requerida responde 403", async () => {
    const res = await setup(session(["home"])).handle(request("GET", "/search/abc"));
    assert.equal(res.status, 403);
  });

  it("con la sección pasa los parámetros de la ruta", async () => {
    const res = await setup(session(["search"])).handle(request("GET", "/search/abc"));
    assert.equal(res.status, 200);
    assert.equal(res.body, "id=abc");
  });

  it("HEAD se atiende como GET, con los mismos permisos", async () => {
    assert.equal((await setup(null).handle(request("HEAD", "/login"))).status, 200);
    assert.equal((await setup(null).handle(request("HEAD", "/"))).headers.location, "/login");
    assert.equal((await setup(session(["home"])).handle(request("HEAD", "/search/abc"))).status, 403);
    assert.equal((await setup(session(["search"])).handle(request("HEAD", "/search"))).status, 404);
  });

  it("POST sin token CSRF responde 403", async () => {
    const res = await setup(session(["search"])).handle(request("POST", "/search"));
    assert.equal(res.status, 403);
  });

  it("POST con token CSRF distinto responde 403", async () => {
    const form = new URLSearchParams({ _csrf: "otro" });
    const res = await setup(session(["search"])).handle(request("POST", "/search", { form }));
    assert.equal(res.status, 403);
  });

  it("POST con token CSRF correcto en el formulario o en la cabecera pasa", async () => {
    const router = setup(session(["search"]));
    const byForm = await router.handle(
      request("POST", "/search", { form: new URLSearchParams({ _csrf: "csrf-ok" }) }),
    );
    assert.equal(byForm.status, 201);
    const byHeader = await router.handle(
      request("POST", "/search", { headers: new Map([["x-csrf-token", "csrf-ok"]]) }),
    );
    assert.equal(byHeader.status, 201);
  });

  it("las rutas 'any' exigen sesión pero no una sección", async () => {
    const form = new URLSearchParams({ _csrf: "csrf-ok" });
    assert.equal((await setup(session([])).handle(request("POST", "/logout", { form }))).status, 302);
    assert.equal((await setup(null).handle(request("POST", "/logout", { form }))).headers.location, "/login");
  });

  it("ruta inexistente responde 404 y método no registrado también", async () => {
    const router = setup(session(["home"]));
    assert.equal((await router.handle(request("GET", "/nada"))).status, 404);
    assert.equal((await router.handle(request("DELETE", "/"))).status, 404);
  });

  it("decodifica parámetros con caracteres especiales", async () => {
    const res = await setup(session(["search"])).handle(request("GET", "/search/a%20b"));
    assert.equal(res.body, "id=a b");
  });
});

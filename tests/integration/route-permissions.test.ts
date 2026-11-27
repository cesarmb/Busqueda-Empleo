// SC-004: recorre la tabla de rutas del contrato y comprueba el acceso de cada una con cada tipo de cuenta.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { maxSections, type Section } from "../../src/domain/permissions.js";
import type { AppResponse } from "../../src/web/router.js";
import { appRequest } from "../helpers/app.js";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";

interface RouteRow {
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly access: "pública" | "cualquiera" | Section;
}

const CONTRACT = "specs/001-job-search-portal/contracts/http-routes.md";
/** La atiende el servidor antes del enrutador (se prueba en server-headers.test.ts). */
const SERVED_BY_SERVER = new Set(["/robots.txt"]);
const PARAMS: Readonly<Record<string, string>> = { id: "no-existe", provider: "anthropic", tool: "apify" };

function contractRoutes(): RouteRow[] {
  const rows: RouteRow[] = [];
  for (const line of readFileSync(CONTRACT, "utf8").split("\n")) {
    const m = /^\| (GET|POST) \| `([^`]+)` \| ([^ |]+) \|/.exec(line);
    if (m !== null)
      rows.push({ method: m[1] as "GET" | "POST", path: m[2] ?? "", access: m[3] as RouteRow["access"] });
  }
  return rows;
}

const concrete = (path: string) => path.replace(/:([a-z]+)/g, (_, name: string) => PARAMS[name] ?? "x");

const toLogin = (res: AppResponse) => res.status === 302 && res.headers.location === "/login";

/** Cerrar sesión también lleva al login, pero borrando la cookie de la sesión. */
const loggedOut = (res: AppResponse) => toLogin(res) && res.headers["set-cookie"] !== undefined;

/** La ruta existe y dejó pasar a la persona: ni 403, ni redirección al login, ni el 404 del enrutador. */
function allowed(res: AppResponse): boolean {
  if (loggedOut(res)) return true;
  return res.status !== 403 && !toLogin(res) && !(res.status === 404 && res.body === "No encontrado");
}

async function setup() {
  const w = fullApp();
  const admin = await w.login(ADMIN_EMAIL);
  await admin.post("/admin/users", { email: "ana@b.mx", name: "Ana", role: "user" });
  await admin.post("/admin/users", { email: "beto@b.mx", name: "Beto", role: "user" });
  await admin.post("/admin/users", { email: "carla@b.mx", name: "Carla", role: "user" });
  const ids = Object.fromEntries(
    (w.db.prepare("SELECT id, email FROM users").all() as { id: string; email: string }[]).map((u) => [
      u.email,
      u.id,
    ]),
  );
  // Beto solo conserva Home.
  await admin.post(`/admin/users/${ids["beto@b.mx"]}/sections`, { sections: "home" });
  // Carla tenía sesión y la dieron de baja.
  const carla = await w.login("carla@b.mx");
  await admin.post(`/admin/users/${ids["carla@b.mx"]}/deactivate`);
  return { w, carla };
}

const send = (
  client: { get(p: string): Promise<AppResponse>; post(p: string): Promise<AppResponse> },
  r: RouteRow,
) => (r.method === "GET" ? client.get(concrete(r.path)) : client.post(concrete(r.path)));

describe("permisos de todas las rutas del contrato", () => {
  const routes = contractRoutes();

  it("el contrato tiene las rutas de todas las secciones", () => {
    assert.ok(routes.length >= 35, `solo se leyeron ${routes.length} rutas`);
    for (const access of [
      "pública",
      "cualquiera",
      "home",
      "search",
      "portals",
      "connect",
      "admin_portals",
      "admin_users",
    ]) {
      assert.ok(
        routes.some((r) => r.access === access),
        access,
      );
    }
  });

  it("sin sesión: las públicas responden y las demás llevan al login", async () => {
    const { w } = await setup();
    for (const r of routes.filter((x) => !SERVED_BY_SERVER.has(x.path))) {
      const res = await send(w.anonymous, r);
      if (r.access === "pública") assert.ok(allowed(res), `${r.method} ${r.path} → ${res.status}`);
      else assert.ok(toLogin(res), `${r.method} ${r.path} → ${res.status}`);
    }
  });

  it("con rol usuario: entra a sus secciones y recibe 403 en las de administración", async () => {
    const { w } = await setup();
    const userMax = maxSections("user");
    for (const r of routes.filter((x) => x.access !== "pública")) {
      const ana = await w.login("ana@b.mx"); // sesión nueva en cada ruta: /logout la cierra
      const res = await send(ana, r);
      const expected = r.access === "cualquiera" || userMax.includes(r.access as Section);
      assert.equal(allowed(res), expected, `${r.method} ${r.path} → ${res.status}`);
      if (!expected) assert.equal(res.status, 403, `${r.method} ${r.path}`);
    }
  });

  it("con rol usuario sin la sección: 403 en todo salvo Home y cerrar sesión", async () => {
    const { w } = await setup();
    for (const r of routes.filter((x) => x.access !== "pública")) {
      const beto = await w.login("beto@b.mx");
      const res = await send(beto, r);
      const expected = r.access === "cualquiera" || r.access === "home";
      assert.equal(allowed(res), expected, `${r.method} ${r.path} → ${res.status}`);
      if (!expected) assert.equal(res.status, 403, `${r.method} ${r.path}`);
    }
  });

  it("con rol administrador: entra a todas las rutas", async () => {
    const { w } = await setup();
    for (const r of routes.filter((x) => x.access !== "pública")) {
      const admin = await w.login(ADMIN_EMAIL);
      const res = await send(admin, r);
      assert.ok(allowed(res), `${r.method} ${r.path} → ${res.status}`);
    }
  });

  it("con una cuenta dada de baja: toda ruta con sesión lleva al login", async () => {
    const { carla } = await setup();
    for (const r of routes.filter((x) => x.access !== "pública")) {
      assert.ok(toLogin(await send(carla, r)), `${r.method} ${r.path}`);
    }
  });

  it("todo POST sin el token CSRF de la sesión responde 403", async () => {
    const { w } = await setup();
    const admin = await w.login(ADMIN_EMAIL);
    for (const r of routes.filter((x) => x.method === "POST" && x.access !== "pública")) {
      const res = await w.app.router.handle(
        appRequest("POST", concrete(r.path), { cookie: admin.cookie, form: { _csrf: "otro" } }),
      );
      assert.equal(res.status, 403, r.path);
    }
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adminSetup, FILTERS } from "../helpers/admin.js";

describe("administrar usuarios", () => {
  it("lista a las personas con rol, estado y secciones; solo la ve quien tiene la sección", async () => {
    const w = adminSetup();
    const ana = w.users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
    const res = await w.http.get("/admin/users");
    assert.equal(res.status, 200);
    const body = String(res.body);
    assert.match(body, /ana@b\.mx/);
    assert.match(body, /Usuario/);
    assert.match(body, /Activa/);
    const anaHttp = w.as(w.sessions.create(ana.id));
    assert.equal((await anaHttp.get("/admin/users")).status, 403);
  });

  it("cada celda lleva el nombre de su columna para mostrarse como tarjeta en pantallas angostas", async () => {
    const w = adminSetup();
    w.users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
    const body = String((await w.http.get("/admin/users")).body);
    const tbody = /<tbody>([\s\S]*?)<\/tbody>/.exec(body)?.[1] ?? "";
    const cells = tbody.match(/<td[^>]*>/g) ?? [];
    assert.ok(cells.length >= 6);
    for (const cell of cells) assert.match(cell, /data-label="[^"]+"/, cell);
    assert.match(tbody, /<td data-label="Acciones" class="actions">/);
  });

  it("da de alta con correo, nombre y rol y empieza con todas las secciones del rol; 409 si el correo existe", async () => {
    const w = adminSetup();
    const res = await w.http.post("/admin/users", { email: " Beto@B.mx ", name: "Beto", role: "user" });
    assert.equal(res.status, 303);
    const beto = w.users.findByEmail("beto@b.mx");
    assert.ok(beto);
    assert.deepEqual(w.users.sections(beto.id), ["home", "search", "portals", "connect", "linkedin"]);
    const again = await w.http.post("/admin/users", { email: "beto@b.mx", name: "Otro", role: "user" });
    assert.equal(again.status, 409);
    assert.match(String(again.body), /Ya existe/);
    const bad = await w.http.post("/admin/users", { email: "no-es-correo", name: "X", role: "user" });
    assert.equal(bad.status, 422);
  });

  it("cambia secciones dentro del máximo del rol; una fuera del máximo responde 422", async () => {
    const w = adminSetup();
    const ana = w.users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
    const version = w.users.findById(ana.id)?.updatedAt ?? "";
    const ok = await w.http.post(`/admin/users/${ana.id}/sections`, {
      sections: ["home", "search"],
      version,
    });
    assert.equal(ok.status, 303);
    assert.deepEqual(w.users.sections(ana.id), ["home", "search"]);
    const tooMuch = await w.http.post(`/admin/users/${ana.id}/sections`, {
      sections: ["home", "admin_users"],
      version,
    });
    assert.equal(tooMuch.status, 422);
    assert.deepEqual(w.users.sections(ana.id), ["home", "search"]);
  });

  it("los cambios de permisos aplican en la siguiente acción del usuario", async () => {
    const w = adminSetup();
    const ana = w.users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
    const anaHttp = w.as(w.sessions.create(ana.id));
    assert.equal((await anaHttp.get("/search")).status, 200);
    await w.http.post(`/admin/users/${ana.id}/sections`, { sections: ["home"] });
    assert.equal((await anaHttp.get("/search")).status, 403);
  });

  it("un administrador siempre conserva Administrar usuarios", async () => {
    const w = adminSetup();
    await w.http.post(`/admin/users/${w.admin.id}/sections`, { sections: ["home"] });
    assert.deepEqual(w.users.sections(w.admin.id), ["home", "admin_users"]);
  });

  it("cambiar el rol ajusta las secciones al máximo del nuevo rol", async () => {
    const w = adminSetup();
    const ana = w.users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
    await w.http.post(`/admin/users/${ana.id}/sections`, { sections: ["home"] });
    assert.equal((await w.http.post(`/admin/users/${ana.id}/role`, { role: "admin" })).status, 303);
    assert.equal(w.users.findById(ana.id)?.role, "admin");
    assert.equal(w.users.sections(ana.id).length, 7);
    await w.http.post(`/admin/users/${ana.id}/role`, { role: "user" });
    assert.deepEqual(w.users.sections(ana.id), ["home", "search", "portals", "connect", "linkedin"]);
    assert.equal((await w.http.post(`/admin/users/${ana.id}/role`, { role: "jefe" })).status, 422);
  });

  it("el último administrador activo no se puede dar de baja ni perder el rol", async () => {
    const w = adminSetup();
    const role = await w.http.post(`/admin/users/${w.admin.id}/role`, { role: "user" });
    assert.equal(role.status, 422);
    assert.match(String(role.body), /último administrador/);
    assert.equal((await w.http.post(`/admin/users/${w.admin.id}/deactivate`)).status, 422);
    assert.equal(w.users.findById(w.admin.id)?.role, "admin");
    assert.equal(w.users.findById(w.admin.id)?.status, "active");
  });

  it("la baja lógica cierra sus sesiones y cancela sus búsquedas en curso; se puede reactivar", async () => {
    const w = adminSetup();
    const ana = w.users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
    const anaHttp = w.as(w.sessions.create(ana.id));
    const job = w.searches.create({ userId: ana.id, filters: FILTERS, portals: ["occ"], withRanking: false });
    const res = await w.http.post(`/admin/users/${ana.id}/deactivate`);
    assert.equal(res.status, 303);
    assert.equal(w.users.findById(ana.id)?.status, "deactivated");
    assert.deepEqual(w.cancelled, [job.id]);
    assert.equal((await anaHttp.get("/search")).status, 302, "su sesión ya no sirve");
    assert.equal((await w.http.post(`/admin/users/${ana.id}/reactivate`)).status, 303);
    assert.equal(w.users.findById(ana.id)?.status, "active");
  });

  it("una cuenta eliminada no se puede reactivar", async () => {
    const w = adminSetup();
    const ana = w.users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
    w.users.setStatus(ana.id, "erased");
    const res = await w.http.post(`/admin/users/${ana.id}/reactivate`);
    assert.equal(res.status, 422);
    assert.match(String(res.body), /cuenta nueva/);
  });

  it("si otro administrador cambió a la persona mientras tanto, gana el último guardado y se avisa", async () => {
    const w = adminSetup();
    const ana = w.users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
    const stale = w.users.findById(ana.id)?.updatedAt ?? "";
    w.clock.advance(1_000);
    await w.http.post(`/admin/users/${ana.id}/sections`, { sections: ["home", "search"], version: stale });
    w.clock.advance(1_000);
    const res = await w.http.post(`/admin/users/${ana.id}/sections`, { sections: ["home"], version: stale });
    assert.equal(res.status, 303);
    assert.match(res.headers.location ?? "", /aviso=cambio/);
    assert.deepEqual(w.users.sections(ana.id), ["home"], "gana el último guardado");
    const page = await w.http.get(String(res.headers.location));
    assert.match(String(page.body), /otro administrador/i);
  });

  it("acciones sobre una persona que no existe responden 404", async () => {
    const w = adminSetup();
    assert.equal((await w.http.post("/admin/users/nadie/deactivate")).status, 404);
  });
});

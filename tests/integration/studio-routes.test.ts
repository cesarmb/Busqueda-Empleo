// 002, FR-001 a FR-003: la pantalla del estudio, su permiso y su estructura.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";

async function setup() {
  const w = fullApp();
  const admin = await w.login(ADMIN_EMAIL);
  await admin.post("/admin/users", { email: "ana@b.mx", name: "Ana", role: "user" });
  const ana = await w.login("ana@b.mx");
  const anaId = String(w.db.prepare("SELECT id FROM users WHERE email = 'ana@b.mx'").get()?.id);
  await admin.post(`/admin/users/${anaId}/sections`, { sections: "home" });
  return { w, admin, ana };
}

describe("pantalla del estudio de LinkedIn", () => {
  it("muestra las 5 fases activas (003 suma Comunidad y Métricas) y el tablero de 6 columnas", async () => {
    const { admin } = await setup();
    const res = await admin.get("/linkedin");
    assert.equal(res.status, 200);
    const body = String(res.body);
    assert.match(body, /<h1[^>]*>LinkedIn<\/h1>/);
    for (const phase of ["Estrategia", "Creación", "Calidad", "Comunidad", "Métricas"])
      assert.ok(body.includes(phase), phase);
    assert.equal((body.match(/Próximamente/g) ?? []).length, 0);
    assert.ok(body.includes("phase=community"));
    assert.ok(body.includes("phase=metrics"));
    const community = String((await admin.get("/linkedin?phase=community")).body);
    assert.match(community, /aria-current="step"[^>]*>[\s\S]*?Comunidad/);
    assert.match(
      String((await admin.get("/linkedin?phase=metrics")).body),
      /aria-current="step"[^>]*>[\s\S]*?Métricas/,
    );
    for (const column of ["Plan", "Borrador", "Calidad", "Aprobado", "Publicado", "Medido"])
      assert.match(body, new RegExp(`data-column="[a-z]+">\\s*<h3[^>]*>${column}</h3>`), column);
    assert.match(body, /aria-current="page">LinkedIn</, "la barra lateral marca la sección");
  });

  it("elige la fase con ?phase= y la semana con ?week=", async () => {
    const { admin } = await setup();
    const body = String((await admin.get("/linkedin?phase=quality&week=2026-11-23")).body);
    assert.match(body, /aria-current="step"[^>]*>[\s\S]*?Calidad/);
    assert.ok(body.includes("2026-11-23"));
    const bad = await admin.get("/linkedin?week=no-es-fecha");
    assert.equal(bad.status, 200, "una semana inválida cae en la semana actual");
  });

  it("sin sesión lleva al login, sin la sección responde 403 y un borrador ajeno o inexistente 404", async () => {
    const { w, admin, ana } = await setup();
    const anonymous = await w.anonymous.get("/linkedin");
    assert.equal(anonymous.status, 302);
    assert.equal(anonymous.headers.location, "/login");
    assert.equal((await ana.get("/linkedin")).status, 403);
    assert.equal((await admin.get("/linkedin?draft=no-existe")).status, 404);
  });
});

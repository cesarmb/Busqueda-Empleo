import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SessionContext } from "../../../src/web/router.js";
import { html } from "../../../src/web/views/html.js";
import { page } from "../../../src/web/views/layout.js";

function session(sections: SessionContext["sections"]): SessionContext {
  return {
    user: { id: "u1", name: "Ana <script>", email: "ana@b.mx", role: "user" },
    sections,
    csrfToken: "tok-123",
  };
}

function navLabels(body: string): string[] {
  const nav = /<nav class="sidebar"[\s\S]*?<\/nav>/.exec(body)?.[0] ?? "";
  return [...nav.matchAll(/<a [^>]*>([^<]+)<\/a>|<button[^>]*>([^<]+)<\/button>/g)].map((m) =>
    (m[1] ?? m[2] ?? "").trim(),
  );
}

describe("plantilla base", () => {
  it("la barra lateral muestra solo las secciones del usuario, en el orden fijo, y Cerrar sesión", () => {
    const body = String(page("Buscar", session(["connect", "search", "home"]), html`<p>x</p>`));
    assert.deepEqual(navLabels(body), ["Home", "Buscar", "Conectar", "Cerrar sesión"]);
  });

  it("un administrador ve todas, con las de administración al final", () => {
    const body = String(
      page("Home", session(["admin_users", "admin_portals", "connect", "portals", "search", "home"]), html``),
    );
    assert.deepEqual(navLabels(body), [
      "Home",
      "Buscar",
      "Portales",
      "Conectar",
      "Administrar portales",
      "Administrar usuarios",
      "Cerrar sesión",
    ]);
  });

  it("Cerrar sesión es un formulario POST con el token CSRF", () => {
    const body = String(page("Home", session(["home"]), html``));
    assert.match(
      body,
      /<form method="post" action="\/logout"[^>]*>\s*<input type="hidden" name="_csrf" value="tok-123">/,
    );
  });

  it("marca la sección actual y enlaza cada sección a su ruta", () => {
    const body = String(page("Buscar", session(["home", "search"]), html``, { current: "search" }));
    assert.match(body, /<a href="\/search" aria-current="page">Buscar<\/a>/);
    assert.match(body, /<a href="\/">Home<\/a>/);
  });

  it("escapa el título y no se indexa", () => {
    const body = String(page("<b>x</b>", session(["home"]), html``));
    assert.match(body, /<title>&lt;b&gt;x&lt;\/b&gt; · Búsqueda de empleo<\/title>/);
    assert.match(body, /<meta name="robots" content="noindex, nofollow">/);
  });
});

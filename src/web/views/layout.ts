import { MENU_SECTIONS, type Section } from "../../domain/permissions.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";

/** Etiqueta y ruta de cada sección (FR-002); el menú lateral solo muestra las de MENU_SECTIONS. */
export const SECTION_LINKS: Readonly<Record<Section, { readonly label: string; readonly href: string }>> = {
  home: { label: "Home", href: "/" },
  search: { label: "Buscar", href: "/search" },
  portals: { label: "Portales", href: "/portals" },
  connect: { label: "Conectar", href: "/connect" },
  linkedin: { label: "LinkedIn", href: "/linkedin" },
  linkedin_publish: { label: "Publicar en LinkedIn", href: "/linkedin" },
  admin_portals: { label: "Administrar portales", href: "/admin/portals" },
  admin_users: { label: "Administrar usuarios", href: "/admin/users" },
};

export interface PageOptions {
  readonly scripts?: readonly string[];
  /** Sección que se marca como actual en el menú. */
  readonly current?: Section;
}

function sidebar(session: SessionContext, current: Section | undefined): SafeHtml {
  const sections = MENU_SECTIONS.filter((s) => session.sections.includes(s));
  return html`<nav class="sidebar" aria-label="Secciones">
    <p class="brand">Búsqueda de empleo</p>
    <ul>
      ${sections.map((s) => {
        const { label, href } = SECTION_LINKS[s];
        return html`<li>${
          s === current
            ? html`<a href="${href}" aria-current="page">${label}</a>`
            : html`<a href="${href}">${label}</a>`
        }</li>`;
      })}
    </ul>
    <form method="post" action="/logout" class="logout">
      <input type="hidden" name="_csrf" value="${session.csrfToken}">
      <button type="submit">Cerrar sesión</button>
    </form>
  </nav>`;
}

/** Página base de las secciones privadas, con la barra lateral según las secciones del usuario. */
export function page(
  title: string,
  session: SessionContext,
  body: SafeHtml,
  options: PageOptions = {},
): SafeHtml {
  return html`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${title} · Búsqueda de empleo</title>
  <link rel="preload" href="/static/fonts/GeneralSans-Variable.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/static/css/app.css">
  ${(options.scripts ?? []).map((src) => html`<script type="module" src="${src}"></script>`)}
</head>
<body class="app">
  <a class="skip-link" href="#contenido">Saltar al contenido</a>
  ${sidebar(session, options.current)}
  <main class="content" id="contenido" tabindex="-1">
    ${body}
  </main>
</body>
</html>`;
}

import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";

/** Página base de las secciones privadas. El menú lateral completo llega con la Historia 2. */
export function page(
  title: string,
  _session: SessionContext,
  body: SafeHtml,
  scripts: readonly string[] = [],
): SafeHtml {
  return html`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${title} · Búsqueda de empleo</title>
  <link rel="stylesheet" href="/static/css/app.css">
  ${scripts.map((src) => html`<script type="module" src="${src}"></script>`)}
</head>
<body>
  <main class="content">
    ${body}
  </main>
</body>
</html>`;
}

import type { AppResponse, SessionContext } from "../router.js";
import { html } from "./html.js";
import { page } from "./layout.js";

/** FR-003: 403 "Sin acceso" sin nada del contenido de la sección pedida. */
export function forbiddenPage(session: SessionContext): AppResponse {
  const body = page(
    "Sin acceso",
    session,
    html`<h1>Sin acceso</h1>
    <p>No tienes permiso para abrir esta sección. Si crees que es un error, pide a un administrador que
    revise tus permisos.</p>`,
  );
  return { status: 403, headers: { "content-type": "text/html; charset=utf-8" }, body: body.toString() };
}

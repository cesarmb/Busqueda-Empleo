import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";
import { page } from "./layout.js";

/** FR-008: solo una pantalla de bienvenida con el nombre del usuario. */
export function homePage(session: SessionContext): SafeHtml {
  return page(
    "Home",
    session,
    html`<h1>Te damos la bienvenida, ${session.user.name}</h1>
    <p>Desde aquí buscas vacantes en varios portales a la vez. Usa el menú de la izquierda para empezar.</p>`,
    { current: "home" },
  );
}

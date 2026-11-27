import { createPkce } from "../../adapters/google/oidc.js";
import type { RandomSource } from "../../domain/ports.js";
import type { OAuthStatesRepo } from "../../storage/repositories/oauth-states.js";
import type { UsersRepo } from "../../storage/repositories/users.js";
import { type AppResponse, type Router, redirect } from "../router.js";
import { SESSION_COOKIE, type SessionStore } from "../session.js";
import { loginPage } from "../views/login.js";

/** Lo que el flujo de login necesita de Google; se sustituye en pruebas. */
export interface GoogleLogin {
  authorizationUrl(state: string, codeChallenge: string): URL;
  /** Correo verificado del ID token, o null si el intercambio o la verificación fallan. */
  emailFromCode(code: string, verifier: string): Promise<string | null>;
}

export function htmlResponse(status: number, body: { toString(): string }): AppResponse {
  return { status, headers: { "content-type": "text/html; charset=utf-8" }, body: body.toString() };
}

export function registerAuthRoutes(
  router: Router,
  deps: {
    readonly google: GoogleLogin;
    readonly states: OAuthStatesRepo;
    readonly users: UsersRepo;
    readonly sessions: SessionStore;
    readonly random: RandomSource;
  },
): void {
  router.get("/login", "public", (ctx) => htmlResponse(200, loginPage(ctx.req.url.searchParams.get("e"))));

  router.get("/auth/google/start", "public", () => {
    const state = Buffer.from(deps.random.bytes(24)).toString("base64url");
    const pkce = createPkce(deps.random);
    deps.states.save(state, pkce.verifier, "login", null);
    return redirect(deps.google.authorizationUrl(state, pkce.challenge).toString());
  });

  router.get("/auth/google/callback", "public", async (ctx) => {
    const params = ctx.req.url.searchParams;
    const pending = deps.states.take(params.get("state") ?? "", "login");
    if (params.get("error") !== null) return redirect("/login?e=cancelled");
    if (pending === null) return redirect("/login?e=expired");
    const code = params.get("code");
    if (code === null || code === "") return redirect("/login?e=error");

    const email = await deps.google.emailFromCode(code, pending.verifier);
    if (email === null) return redirect("/login?e=error");

    const user = deps.users.findByEmail(email);
    if (user === undefined || user.status !== "active") return redirect("/login?e=denied");

    const { setCookie } = deps.sessions.create(user.id);
    return redirect("/", { "set-cookie": setCookie });
  });

  // FR-005: cerrar sesión la invalida de inmediato en el servidor y borra la cookie.
  router.post("/logout", "any", (ctx) => {
    const cookie = deps.sessions.destroy(ctx.req.cookies.get(SESSION_COOKIE) ?? "");
    return redirect("/login", { "set-cookie": cookie });
  });
}

import { timingSafeEqual } from "node:crypto";
import type { Role, Section } from "../domain/permissions.js";

export interface AppRequest {
  readonly method: string;
  readonly url: URL;
  /** Cabeceras en minúsculas. */
  readonly headers: ReadonlyMap<string, string>;
  readonly cookies: ReadonlyMap<string, string>;
  /** Campos de formulario (application/x-www-form-urlencoded) ya decodificados. */
  readonly form: URLSearchParams;
  /** Cuerpo crudo, para subidas de archivo o JSON. */
  readonly rawBody: Uint8Array;
}

export interface AppResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string | Uint8Array;
}

export interface SessionUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: Role;
}

export interface SessionContext {
  readonly user: SessionUser;
  readonly sections: readonly Section[];
  readonly csrfToken: string;
}

export interface RouteContext {
  readonly req: AppRequest;
  readonly params: Readonly<Record<string, string>>;
  /** null solo en rutas públicas. */
  readonly session: SessionContext | null;
}

export interface AuthedRouteContext extends RouteContext {
  readonly session: SessionContext;
}

/** "public": sin sesión; "any": cualquier sesión válida; o la sección exigida. */
export type Access = "public" | "any" | Section;

type Handler<C> = (ctx: C) => AppResponse | Promise<AppResponse>;

interface Route {
  readonly method: string;
  readonly segments: readonly string[];
  readonly access: Access;
  readonly handler: Handler<RouteContext>;
}

export interface Router {
  get(pattern: string, access: "public", handler: Handler<RouteContext>): void;
  get(pattern: string, access: Exclude<Access, "public">, handler: Handler<AuthedRouteContext>): void;
  post(pattern: string, access: "public", handler: Handler<RouteContext>): void;
  post(pattern: string, access: Exclude<Access, "public">, handler: Handler<AuthedRouteContext>): void;
  handle(req: AppRequest): Promise<AppResponse>;
}

export const text = (status: number, body: string, headers: Record<string, string> = {}): AppResponse => ({
  status,
  headers: { "content-type": "text/plain; charset=utf-8", ...headers },
  body,
});

export const redirect = (location: string, headers: Record<string, string> = {}): AppResponse => ({
  status: 302,
  headers: { location, ...headers },
  body: "",
});

function matches(route: Route, segments: readonly string[]): Record<string, string> | null {
  if (route.segments.length !== segments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < segments.length; i += 1) {
    const expected = route.segments[i] ?? "";
    const actual = segments[i] ?? "";
    if (expected.startsWith(":")) {
      try {
        params[expected.slice(1)] = decodeURIComponent(actual);
      } catch {
        return null;
      }
    } else if (expected !== actual) {
      return null;
    }
  }
  return params;
}

function split(path: string): string[] {
  return path.split("/").filter((s) => s !== "");
}

function sameToken(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && ab.length > 0 && timingSafeEqual(ab, bb);
}

export function createRouter(deps: {
  readonly resolveSession: (req: AppRequest) => SessionContext | null;
  readonly forbidden?: (session: SessionContext) => AppResponse;
}): Router {
  const routes: Route[] = [];
  const forbidden = deps.forbidden ?? (() => text(403, "Sin acceso"));

  function add(method: string, pattern: string, access: Access, handler: Handler<RouteContext>): void {
    routes.push({ method, segments: split(pattern), access, handler });
  }

  return {
    get(pattern: string, access: Access, handler: Handler<never>) {
      add("GET", pattern, access, handler as Handler<RouteContext>);
    },
    post(pattern: string, access: Access, handler: Handler<never>) {
      add("POST", pattern, access, handler as Handler<RouteContext>);
    },
    async handle(req) {
      const segments = split(req.url.pathname);
      // HEAD se atiende como GET; el servidor de Node no envía el cuerpo.
      const method = req.method === "HEAD" ? "GET" : req.method;
      for (const route of routes) {
        if (route.method !== method) continue;
        const params = matches(route, segments);
        if (params === null) continue;

        if (route.access === "public") {
          return route.handler({ req, params, session: null });
        }
        const session = deps.resolveSession(req);
        if (session === null) return redirect("/login");
        if (route.access !== "any" && !session.sections.includes(route.access)) {
          return forbidden(session);
        }
        if (req.method === "POST") {
          const token = req.form.get("_csrf") ?? req.headers.get("x-csrf-token") ?? "";
          if (!sameToken(token, session.csrfToken)) return text(403, "Token de seguridad inválido");
        }
        return route.handler({ req, params, session });
      }
      return text(404, "No encontrado");
    },
  };
}

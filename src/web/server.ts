import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";
import type { Logger } from "../logging.js";
import { parseMultipart } from "./multipart.js";
import type { AppRequest, AppResponse, Router } from "./router.js";

export const MAX_BODY_BYTES = 6 * 1024 * 1024;

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "content-security-policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "x-robots-tag": "noindex, nofollow",
};

const MIME: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

class BodyTooLarge extends Error {}

async function readBody(req: IncomingMessage): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > MAX_BODY_BYTES) throw new BodyTooLarge();
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const part of (header ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const key = part.slice(0, index).trim();
    try {
      cookies.set(key, decodeURIComponent(part.slice(index + 1).trim()));
    } catch {
      cookies.set(key, part.slice(index + 1).trim());
    }
  }
  return cookies;
}

function send(res: ServerResponse, response: AppResponse, extra: Record<string, string> = {}): void {
  res.writeHead(response.status, { ...SECURITY_HEADERS, ...extra, ...response.headers });
  res.end(response.body);
}

async function serveStatic(publicDir: string, pathname: string): Promise<AppResponse | null> {
  if (!pathname.startsWith("/static/")) return null;
  let relative: string;
  try {
    relative = decodeURIComponent(pathname.slice("/static/".length));
  } catch {
    return { status: 404, headers: {}, body: "No encontrado" };
  }
  const root = resolve(publicDir);
  const file = resolve(root, relative);
  if (!file.startsWith(root + sep)) return { status: 404, headers: {}, body: "No encontrado" };
  try {
    const body = await readFile(file);
    return {
      status: 200,
      headers: {
        "content-type": MIME[extname(file)] ?? "application/octet-stream",
        "cache-control": "public, max-age=300",
      },
      body,
    };
  } catch {
    return { status: 404, headers: {}, body: "No encontrado" };
  }
}

export function createAppServer(deps: {
  readonly router: Router;
  readonly isProduction: boolean;
  readonly publicDir: string;
  readonly logger?: Logger;
}): Server {
  return createServer(async (req, res) => {
    try {
      const host = req.headers.host ?? "localhost";
      const url = new URL(req.url ?? "/", `http://${host}`);
      const hsts: Record<string, string> = {};

      if (deps.isProduction) {
        if (req.headers["x-forwarded-proto"] !== "https") {
          send(res, {
            status: 301,
            headers: { location: `https://${host}${url.pathname}${url.search}` },
            body: "",
          });
          return;
        }
        hsts["strict-transport-security"] = "max-age=31536000; includeSubDomains";
      }

      if (url.pathname === "/robots.txt") {
        send(
          res,
          {
            status: 200,
            headers: { "content-type": "text/plain; charset=utf-8" },
            body: "User-agent: *\nDisallow: /\n",
          },
          hsts,
        );
        return;
      }

      const asset = await serveStatic(deps.publicDir, url.pathname);
      if (asset !== null) {
        send(res, asset, hsts);
        return;
      }

      let rawBody: Uint8Array;
      try {
        rawBody = await readBody(req);
      } catch (err) {
        if (err instanceof BodyTooLarge) {
          send(
            res,
            {
              status: 413,
              headers: { "content-type": "text/plain; charset=utf-8" },
              body: "El archivo es demasiado grande",
            },
            hsts,
          );
          return;
        }
        throw err;
      }

      const contentType = req.headers["content-type"] ?? "";
      // Los campos de texto de un multipart (p. ej. el token CSRF de la subida del CV) también van a `form`.
      const form = contentType.startsWith("application/x-www-form-urlencoded")
        ? new URLSearchParams(Buffer.from(rawBody).toString("utf8"))
        : (parseMultipart(rawBody, contentType)?.fields ?? new URLSearchParams());
      const headers = new Map<string, string>();
      for (const [key, value] of Object.entries(req.headers)) {
        if (typeof value === "string") headers.set(key.toLowerCase(), value);
      }

      const appReq: AppRequest = {
        method: req.method ?? "GET",
        url,
        headers,
        cookies: parseCookies(req.headers.cookie),
        form,
        rawBody,
      };
      const response = await deps.router.handle(appReq);
      send(res, response, { "cache-control": "no-store", ...hsts });
    } catch (err) {
      deps.logger?.error("http.unhandled", { message: err instanceof Error ? err.message : String(err) });
      if (!res.headersSent) {
        send(res, {
          status: 500,
          headers: { "content-type": "text/plain; charset=utf-8" },
          body: "Ocurrió un error inesperado",
        });
      } else {
        res.end();
      }
    }
  });
}

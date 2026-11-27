import type { AppRequest } from "../../src/web/router.js";

/** Construye una petición para probar el enrutador sin levantar el servidor. */
export function appRequest(
  method: string,
  path: string,
  opts: {
    readonly cookie?: string;
    readonly form?: Record<string, string>;
    readonly headers?: Record<string, string>;
    readonly body?: Uint8Array;
  } = {},
): AppRequest {
  const cookies = new Map<string, string>();
  for (const part of (opts.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k) cookies.set(k, v.join("="));
  }
  return {
    method,
    url: new URL(`http://localhost${path}`),
    headers: new Map(Object.entries(opts.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])),
    cookies,
    form: new URLSearchParams(opts.form ?? {}),
    rawBody: opts.body ?? new Uint8Array(),
  };
}

/** Extrae "sid=valor" de una cabecera Set-Cookie. */
export function cookieFrom(setCookie: string | undefined): string {
  return (setCookie ?? "").split(";")[0] ?? "";
}

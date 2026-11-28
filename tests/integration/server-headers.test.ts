import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { createRouter } from "../../src/web/router.js";
import { createAppServer } from "../../src/web/server.js";

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'";

async function listen(isProduction: boolean) {
  const publicDir = mkdtempSync(join(tmpdir(), "public-"));
  writeFileSync(join(publicDir, "app.css"), "body{}");
  writeFileSync(join(publicDir, "fuente.woff2"), "wOF2");
  const router = createRouter({ resolveSession: () => null });
  router.get("/login", "public", () => ({
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
    body: "<p>login</p>",
  }));
  router.post("/echo", "public", (ctx) => ({
    status: 200,
    headers: {},
    body: `${ctx.req.form.get("a")}|${ctx.req.cookies.get("c")}`,
  }));
  const server = createAppServer({ router, isProduction, publicDir });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${port}` };
}

describe("servidor HTTP y cabeceras de seguridad", () => {
  let dev: Awaited<ReturnType<typeof listen>>;
  let prod: Awaited<ReturnType<typeof listen>>;

  before(async () => {
    dev = await listen(false);
    prod = await listen(true);
  });
  after(() => {
    dev.server.close();
    prod.server.close();
  });

  it("toda respuesta lleva CSP, nosniff, referrer y noindex", async () => {
    for (const path of ["/login", "/no-existe", "/robots.txt", "/static/app.css"]) {
      const res = await fetch(dev.base + path);
      assert.equal(res.headers.get("content-security-policy"), CSP, path);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff", path);
      assert.equal(res.headers.get("referrer-policy"), "same-origin", path);
      assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow", path);
    }
  });

  it("las páginas no se guardan en caché", async () => {
    const res = await fetch(`${dev.base}/login`);
    assert.equal(res.headers.get("cache-control"), "no-store");
  });

  it("/robots.txt bloquea todo", async () => {
    const res = await fetch(`${dev.base}/robots.txt`);
    assert.equal(await res.text(), "User-agent: *\nDisallow: /\n");
  });

  it("sirve archivos de public/ bajo /static y no permite salir de la carpeta", async () => {
    const css = await fetch(`${dev.base}/static/app.css`);
    assert.equal(css.status, 200);
    assert.match(css.headers.get("content-type") ?? "", /text\/css/);
    const outside = await fetch(`${dev.base}/static/..%2F..%2Fetc%2Fpasswd`);
    assert.equal(outside.status, 404);
  });

  it("sirve las fuentes alojadas en el sitio como font/woff2", async () => {
    const font = await fetch(`${dev.base}/static/fuente.woff2`);
    assert.equal(font.status, 200);
    assert.equal(font.headers.get("content-type"), "font/woff2");
  });

  it("lee formularios y cookies", async () => {
    const res = await fetch(`${dev.base}/echo`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: "c=galleta" },
      body: "a=hola+mundo",
    });
    assert.equal(await res.text(), "hola mundo|galleta");
  });

  it("en producción redirige a https si la petición no vino cifrada", async () => {
    const res = await fetch(`${prod.base}/login`, { redirect: "manual" });
    assert.equal(res.status, 301);
    assert.match(res.headers.get("location") ?? "", /^https:\/\/127\.0\.0\.1:\d+\/login$/);
  });

  it("en producción atiende si el proxy indica https", async () => {
    const res = await fetch(`${prod.base}/login`, { headers: { "x-forwarded-proto": "https" } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("strict-transport-security") ?? "", /max-age=/);
  });

  it("rechaza cuerpos de más de 6 MB", async () => {
    const res = await fetch(`${dev.base}/echo`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "a=".padEnd(6 * 1024 * 1024 + 10, "x"),
    });
    assert.equal(res.status, 413);
  });
});

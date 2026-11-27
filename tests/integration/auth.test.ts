import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { createOAuthStatesRepo } from "../../src/storage/repositories/oauth-states.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { type GoogleLogin, registerAuthRoutes } from "../../src/web/handlers/auth.js";
import { createRouter } from "../../src/web/router.js";
import { createSessionStore, SESSION_COOKIE } from "../../src/web/session.js";
import { appRequest, cookieFrom } from "../helpers/app.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

function setup(emailFromGoogle: string | null) {
  const db = freshDb();
  const clock = new FakeClock();
  const random = new FakeRandom();
  const users = createUsersRepo(db, clock, new SequentialIdGenerator("u"));
  const sessions = createSessionStore({ db, clock, random, users, secureCookies: false });
  const states = createOAuthStatesRepo(db, clock, createCipher(Buffer.alloc(32, 1), random));
  const exchanged: string[] = [];
  const google: GoogleLogin = {
    authorizationUrl: (state, challenge) =>
      new URL(`https://accounts.google.com/o/oauth2/v2/auth?state=${state}&code_challenge=${challenge}`),
    async emailFromCode(code, verifier) {
      exchanged.push(`${code}:${verifier}`);
      return emailFromGoogle;
    },
  };
  const router = createRouter({
    resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
  });
  registerAuthRoutes(router, { google, states, users, sessions, random });
  router.get("/", "home", () => ({ status: 200, headers: {}, body: "home" }));
  return { db, clock, users, router, exchanged };
}

async function startLogin(router: ReturnType<typeof setup>["router"]): Promise<string> {
  const res = await router.handle(appRequest("GET", "/auth/google/start"));
  assert.equal(res.status, 302);
  return new URL(res.headers.location ?? "").searchParams.get("state") ?? "";
}

describe("inicio de sesión con Google", () => {
  it("/login muestra el botón de Google", async () => {
    const { router } = setup(null);
    const res = await router.handle(appRequest("GET", "/login"));
    assert.equal(res.status, 200);
    assert.match(String(res.body), /Iniciar sesión con Google/);
  });

  it("un correo dado de alta y activo crea sesión y va a /", async () => {
    const { router, users, exchanged } = setup("ana@example.com");
    users.create({ email: "ana@example.com", name: "Ana", role: "user" });
    const state = await startLogin(router);
    const res = await router.handle(appRequest("GET", `/auth/google/callback?state=${state}&code=c1`));
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, "/");
    assert.equal(exchanged.length, 1);
    const home = await router.handle(
      appRequest("GET", "/", { cookie: cookieFrom(res.headers["set-cookie"]) }),
    );
    assert.equal(home.body, "home");
  });

  it("un correo no dado de alta vuelve a /login?e=denied y no crea cuenta", async () => {
    const { router, users } = setup("intruso@example.com");
    const state = await startLogin(router);
    const res = await router.handle(appRequest("GET", `/auth/google/callback?state=${state}&code=c1`));
    assert.equal(res.headers.location, "/login?e=denied");
    assert.equal(res.headers["set-cookie"], undefined);
    assert.equal(users.findByEmail("intruso@example.com"), undefined);
    const page = await router.handle(appRequest("GET", "/login?e=denied"));
    assert.match(String(page.body), /No tienes acceso/);
    assert.doesNotMatch(String(page.body), /intruso/);
  });

  it("un correo dado de baja también se rechaza", async () => {
    const { router, users } = setup("ana@example.com");
    const ana = users.create({ email: "ana@example.com", name: "Ana", role: "user" });
    users.setStatus(ana.id, "deactivated");
    const state = await startLogin(router);
    const res = await router.handle(appRequest("GET", `/auth/google/callback?state=${state}&code=c1`));
    assert.equal(res.headers.location, "/login?e=denied");
  });

  it("si la persona cancela en Google vuelve a /login con mensaje claro", async () => {
    const { router, exchanged } = setup("ana@example.com");
    const state = await startLogin(router);
    const res = await router.handle(
      appRequest("GET", `/auth/google/callback?state=${state}&error=access_denied`),
    );
    assert.equal(res.headers.location, "/login?e=cancelled");
    assert.equal(exchanged.length, 0);
    const page = await router.handle(appRequest("GET", "/login?e=cancelled"));
    assert.match(String(page.body), /cancelaste/i);
  });

  it("un state usado dos veces se rechaza", async () => {
    const { router, users } = setup("ana@example.com");
    users.create({ email: "ana@example.com", name: "Ana", role: "user" });
    const state = await startLogin(router);
    await router.handle(appRequest("GET", `/auth/google/callback?state=${state}&code=c1`));
    const again = await router.handle(appRequest("GET", `/auth/google/callback?state=${state}&code=c1`));
    assert.equal(again.headers.location, "/login?e=expired");
  });

  it("un state vencido (más de 10 min) se rechaza", async () => {
    const { router, users, clock, exchanged } = setup("ana@example.com");
    users.create({ email: "ana@example.com", name: "Ana", role: "user" });
    const state = await startLogin(router);
    clock.advance(10 * 60_000 + 1);
    const res = await router.handle(appRequest("GET", `/auth/google/callback?state=${state}&code=c1`));
    assert.equal(res.headers.location, "/login?e=expired");
    assert.equal(exchanged.length, 0);
  });

  it("un state desconocido se rechaza", async () => {
    const { router } = setup("ana@example.com");
    const res = await router.handle(appRequest("GET", "/auth/google/callback?state=inventado&code=c1"));
    assert.equal(res.headers.location, "/login?e=expired");
  });

  it("el verifier guardado se cifra en la base", async () => {
    const { router, db } = setup("ana@example.com");
    await startLogin(router);
    const row = db.prepare("SELECT code_verifier FROM oauth_states").get();
    const stored = Buffer.from(row?.code_verifier as Uint8Array).toString("utf8");
    assert.doesNotMatch(stored, /^[A-Za-z0-9_-]{43,}$/);
  });
});

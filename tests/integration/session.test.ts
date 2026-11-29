import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { createSessionStore, SESSION_COOKIE } from "../../src/web/session.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

function setup() {
  const db = freshDb();
  const clock = new FakeClock();
  const users = createUsersRepo(db, clock, new SequentialIdGenerator("u"));
  const store = createSessionStore({ db, clock, random: new FakeRandom(), users, secureCookies: true });
  const ana = users.create({ email: "ana@example.com", name: "Ana", role: "user" });
  return { db, clock, users, store, ana };
}

function cookieValue(setCookie: string): string {
  const match = new RegExp(`^${SESSION_COOKIE}=([^;]+)`).exec(setCookie);
  return match?.[1] ?? "";
}

describe("sesiones", () => {
  it("la cookie es HttpOnly, Secure, SameSite=Lax y Path=/", () => {
    const { store, ana } = setup();
    const { setCookie } = store.create(ana.id);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /Secure/);
    assert.match(setCookie, /SameSite=Lax/);
    assert.match(setCookie, /Path=\//);
  });

  it("en la base solo se guarda el hash SHA-256 del identificador", () => {
    const { db, store, ana } = setup();
    const value = cookieValue(store.create(ana.id).setCookie);
    const rows = db.prepare("SELECT id_hash FROM sessions").all();
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0]?.id_hash, value);
    assert.equal(rows[0]?.id_hash, createHash("sha256").update(value).digest("hex"));
  });

  it("resuelve la sesión con el usuario, sus secciones y el token CSRF", () => {
    const { store, ana } = setup();
    const created = store.create(ana.id);
    const ctx = store.resolve(cookieValue(created.setCookie));
    assert.equal(ctx?.user.email, "ana@example.com");
    assert.deepEqual(ctx?.sections, ["home", "search", "portals", "connect", "linkedin"]);
    assert.equal(ctx?.csrfToken, created.csrfToken);
  });

  it("expira tras 30 min sin actividad y se renueva con cada uso", () => {
    const { clock, store, ana } = setup();
    const value = cookieValue(store.create(ana.id).setCookie);
    clock.advance(29 * 60_000);
    assert.ok(store.resolve(value), "a los 29 min sigue activa");
    clock.advance(29 * 60_000);
    assert.ok(store.resolve(value), "el uso anterior renovó la inactividad");
    clock.advance(30 * 60_000 + 1);
    assert.equal(store.resolve(value), null);
  });

  it("una sesión de un usuario dado de baja o eliminado se invalida", () => {
    const { users, store, ana } = setup();
    const value = cookieValue(store.create(ana.id).setCookie);
    users.setStatus(ana.id, "deactivated");
    assert.equal(store.resolve(value), null);
    users.setStatus(ana.id, "active");
    assert.equal(store.resolve(value), null, "la sesión ya se borró");
  });

  it("destroy borra la sesión y devuelve una cookie vencida", () => {
    const { store, ana } = setup();
    const value = cookieValue(store.create(ana.id).setCookie);
    const expired = store.destroy(value);
    assert.match(expired, /Max-Age=0/);
    assert.equal(store.resolve(value), null);
  });

  it("destroyAllForUser cierra todas las sesiones del usuario", () => {
    const { store, ana } = setup();
    const a = cookieValue(store.create(ana.id).setCookie);
    const b = cookieValue(store.create(ana.id).setCookie);
    store.destroyAllForUser(ana.id);
    assert.equal(store.resolve(a), null);
    assert.equal(store.resolve(b), null);
  });

  it("valores vacíos o desconocidos no resuelven", () => {
    const { store } = setup();
    assert.equal(store.resolve(""), null);
    assert.equal(store.resolve("desconocido"), null);
  });
});

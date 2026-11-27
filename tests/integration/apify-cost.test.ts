import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createPortalsRepo } from "../../src/storage/repositories/portals.js";
import { createSearchesRepo } from "../../src/storage/repositories/searches.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { createVacanciesRepo } from "../../src/storage/repositories/vacancies.js";
import { registerSearchRoutes } from "../../src/web/handlers/search.js";
import { createRouter } from "../../src/web/router.js";
import { createSessionStore, SESSION_COOKIE } from "../../src/web/session.js";
import { appRequest, cookieFrom } from "../helpers/app.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

function setup(apifyConnected = true) {
  const db = freshDb();
  const clock = new FakeClock();
  const ids = new SequentialIdGenerator();
  const users = createUsersRepo(db, clock, ids);
  const sessions = createSessionStore({ db, clock, random: new FakeRandom(), users, secureCookies: false });
  const searches = createSearchesRepo(db, clock, ids);
  const portals = createPortalsRepo(db);
  const router = createRouter({
    resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
  });
  let kicks = 0;
  registerSearchRoutes(router, {
    searches,
    vacancies: createVacanciesRepo(db, ids),
    portals,
    queue: { kick: () => (kicks += 1), cancel: () => true },
    clock,
    apifyConnected: () => apifyConnected,
  });
  const user = users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
  portals.setSelection(user.id, ["linkedin", "indeed", "computrabajo"]);
  const s = sessions.create(user.id);
  const post = (form: Record<string, string>) => {
    const req = appRequest("POST", "/search", { cookie: cookieFrom(s.setCookie) });
    const body = new URLSearchParams({ _csrf: s.csrfToken, windowDays: "30", location: "", ...form });
    body.append("modalities", "hybrid");
    body.append("modalities", "remote");
    return router.handle({ ...req, form: body });
  };
  return { post, searches, userId: user.id, kicks: () => kicks };
}

describe("confirmación de costo de Apify", () => {
  it("si la búsqueda pediría más de 300 vacantes a Apify, pide confirmar con el estimado y no la crea", async () => {
    const w = setup();
    const res = await w.post({ topics: "java, ia" });
    assert.equal(res.status, 200);
    const body = String(res.body);
    assert.match(body, /400 vacantes/);
    assert.match(body, /US\$0\.42/);
    assert.match(body, /name="confirmCost" value="1"/);
    assert.match(body, /name="topics" value="java, ia"/, "conserva los filtros para confirmar");
    assert.equal(w.searches.listForUser(w.userId, "2000-01-01").length, 0);
    assert.equal(w.kicks(), 0);
  });

  it("tras confirmar crea la búsqueda", async () => {
    const w = setup();
    const res = await w.post({ topics: "java, ia", confirmCost: "1" });
    assert.equal(res.status, 303);
    assert.equal(w.searches.listForUser(w.userId, "2000-01-01").length, 1);
    assert.equal(w.kicks(), 1);
  });

  it("por debajo del límite o sin Apify conectado no pide confirmación", async () => {
    assert.equal((await setup().post({ topics: "java" })).status, 303);
    assert.equal((await setup(false).post({ topics: "java, ia, python" })).status, 303);
  });
});

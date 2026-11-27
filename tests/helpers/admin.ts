import type { SearchFilters } from "../../src/domain/filters.js";
import type { Database } from "../../src/storage/db.js";
import { createAuditRepo } from "../../src/storage/repositories/audit.js";
import { createSearchesRepo } from "../../src/storage/repositories/searches.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { registerAdminUsersRoutes } from "../../src/web/handlers/admin-users.js";
import { createRouter } from "../../src/web/router.js";
import { createSessionStore, SESSION_COOKIE } from "../../src/web/session.js";
import { forbiddenPage } from "../../src/web/views/forbidden.js";
import { appRequest, cookieFrom } from "./app.js";
import { freshDb } from "./db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "./fakes.js";

export const FILTERS: SearchFilters = {
  topics: ["java"],
  windowDays: 30,
  modalities: ["remote"],
  location: "",
  salaryFloor: null,
};

/** Sitio con las rutas de Administrar usuarios y un administrador con sesión. */
export function adminSetup(
  makeErase?: (db: Database, clock: FakeClock) => (userId: string) => Promise<void>,
) {
  const db = freshDb();
  const clock = new FakeClock();
  const ids = new SequentialIdGenerator("u");
  const users = createUsersRepo(db, clock, ids);
  const sessions = createSessionStore({ db, clock, random: new FakeRandom(), users, secureCookies: false });
  const audit = createAuditRepo(db, clock, ids);
  const searches = createSearchesRepo(db, clock, ids);
  const router = createRouter({
    resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
    forbidden: forbiddenPage,
  });
  const cancelled: string[] = [];
  const erased: string[] = [];
  registerAdminUsersRoutes(router, {
    users,
    audit,
    closeSessions: (userId) => sessions.destroyAllForUser(userId),
    cancelSearches: (userId) => {
      for (const job of searches.listForUser(userId, "2000-01-01")) {
        if (job.status === "queued" || job.status === "running") {
          searches.setStatus(job.id, "cancelled");
          cancelled.push(job.id);
        }
      }
    },
    erase:
      makeErase?.(db, clock) ??
      (async (userId) => {
        erased.push(userId);
      }),
  });
  router.get("/search", "search", () => ({ status: 200, headers: {}, body: "buscar" }));

  const admin = users.create({ email: "admin@b.mx", name: "Admin", role: "admin" });
  const adminSession = sessions.create(admin.id);
  const as = (session: { setCookie: string; csrfToken: string }) => ({
    get: (path: string) => router.handle(appRequest("GET", path, { cookie: cookieFrom(session.setCookie) })),
    post: (path: string, form: Record<string, string | readonly string[]> = {}) => {
      const body = new URLSearchParams({ _csrf: session.csrfToken });
      for (const [k, v] of Object.entries(form)) {
        for (const value of typeof v === "string" ? [v] : v) body.append(k, value);
      }
      const req = appRequest("POST", path, { cookie: cookieFrom(session.setCookie) });
      return router.handle({ ...req, form: body });
    },
  });
  return {
    db,
    clock,
    users,
    sessions,
    audit,
    searches,
    admin,
    http: as(adminSession),
    as,
    cancelled,
    erased,
  };
}

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import { ERASED_NAME, eraseUser } from "../../src/domain/erase-user.js";
import type { Database } from "../../src/storage/db.js";
import { createConnectionsRepo } from "../../src/storage/repositories/connections.js";
import { createConsentsRepo } from "../../src/storage/repositories/consents.js";
import { createCvsRepo } from "../../src/storage/repositories/cvs.js";
import { createExportsRepo } from "../../src/storage/repositories/exports.js";
import { createSearchesRepo } from "../../src/storage/repositories/searches.js";
import { createSessionsRepo } from "../../src/storage/repositories/sessions.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { createVacanciesRepo } from "../../src/storage/repositories/vacancies.js";
import { adminSetup, FILTERS } from "../helpers/admin.js";
import { type FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

const PERSONAL_TABLES = [
  "cvs",
  "cv_consents",
  "search_jobs",
  "exports",
  "user_portal_selection",
  "connections",
  "sessions",
  "user_sections",
];

function count(db: Database, table: string, userId: string): number {
  return Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).get(userId)?.n ?? 0);
}

function setup(revokeFails = false) {
  const revoked: string[] = [];
  const w = adminSetup((db: Database, clock: FakeClock) => {
    const ids = new SequentialIdGenerator("e");
    const cipher = createCipher(Buffer.alloc(32, 7), new FakeRandom());
    const users = createUsersRepo(db, clock, ids);
    const connections = createConnectionsRepo(db, clock, ids, cipher);
    const sessions = createSessionsRepo(db);
    return (userId) =>
      eraseUser(
        {
          cancelSearches: () => {},
          closeSessions: (id) => sessions.deleteForUser(id),
          sheetsToken: (id) => connections.secretFor(id, "google_sheets"),
          revokeSheets: async (token) => {
            if (revokeFails) throw new Error("sin red");
            revoked.push(token);
          },
          wipe: (id, email) => users.wipe(id, email),
          random: new FakeRandom(),
        },
        userId,
      );
  });
  const ids = new SequentialIdGenerator("d");
  const cipher = createCipher(Buffer.alloc(32, 7), new FakeRandom());
  const ana = w.users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
  createCvsRepo(w.db, w.clock, cipher).save(ana.id, "cv.pdf", new Uint8Array([1, 2, 3]));
  createConsentsRepo(w.db, w.clock, ids).grant(ana.id, "anthropic", "v1");
  const connections = createConnectionsRepo(w.db, w.clock, ids, cipher);
  connections.saveSecret(ana.id, "google_sheets", "1//refresh");
  connections.saveSecret(ana.id, "apify", "apify_api_x");
  const job = createSearchesRepo(w.db, w.clock, ids).create({
    userId: ana.id,
    filters: FILTERS,
    portals: ["occ"],
    withRanking: false,
  });
  w.searches.setStatus(job.id, "done");
  createVacanciesRepo(w.db, ids).merge(job.id, [
    {
      title: "Java Developer",
      company: "Acme",
      link: "https://example.com/1",
      modality: "Remoto",
      location: "México",
      salary: null,
      publishedOn: "2026-11-20",
      publishedApprox: false,
      topic: "java",
      english: "No especifica",
      portals: ["occ"],
      applicants: null,
      description: null,
    },
  ]);
  createExportsRepo(w.db, w.clock, ids).record(job.id, ana.id, "xlsx", null);
  w.sessions.create(ana.id);
  return { ...w, ana, job, revoked };
}

describe("eliminación definitiva", () => {
  it("la pantalla de confirmación dice qué se borra y que no se puede deshacer", async () => {
    const w = setup();
    const res = await w.http.get(`/admin/users/${w.ana.id}/erase`);
    assert.equal(res.status, 200);
    const body = String(res.body);
    assert.match(body, /no se puede deshacer/i);
    assert.match(body, /CV/);
    assert.match(body, /conexiones/i);
    assert.match(body, /name="confirm"/);
  });

  it("exige escribir el correo de la persona para confirmar", async () => {
    const w = setup();
    const res = await w.http.post(`/admin/users/${w.ana.id}/erase`, { confirm: "otra@b.mx" });
    assert.equal(res.status, 422);
    assert.equal(w.users.findById(w.ana.id)?.status, "active");
    assert.equal(count(w.db, "cvs", w.ana.id), 1);
  });

  it("borra sus datos personales, revoca Google y deja la cuenta como eliminada", async () => {
    const w = setup();
    const res = await w.http.post(`/admin/users/${w.ana.id}/erase`, { confirm: " ANA@b.mx " });
    assert.equal(res.status, 303);
    for (const table of PERSONAL_TABLES) assert.equal(count(w.db, table, w.ana.id), 0, table);
    const vacancies = w.db
      .prepare("SELECT COUNT(*) AS n FROM vacancies WHERE search_job_id = ?")
      .get(w.job.id);
    assert.equal(Number(vacancies?.n), 0);
    assert.deepEqual(w.revoked, ["1//refresh"]);
    const user = w.users.findById(w.ana.id);
    assert.equal(user?.status, "erased");
    assert.equal(user?.name, ERASED_NAME);
    assert.doesNotMatch(user?.email ?? "", /ana/);
    assert.match(user?.email ?? "", /^erased:[0-9a-f]{64}$/);
    // Si la persona vuelve, se le da de alta como cuenta nueva con el mismo correo.
    assert.equal(
      (await w.http.post("/admin/users", { email: "ana@b.mx", name: "Ana", role: "user" })).status,
      303,
    );
  });

  it("si Google no responde, igual borra los datos", async () => {
    const w = setup(true);
    assert.equal((await w.http.post(`/admin/users/${w.ana.id}/erase`, { confirm: "ana@b.mx" })).status, 303);
    assert.equal(count(w.db, "connections", w.ana.id), 0);
  });

  it("conserva la auditoría y agrega la eliminación", async () => {
    const w = setup();
    await w.http.post(`/admin/users/${w.ana.id}/deactivate`);
    await w.http.post(`/admin/users/${w.ana.id}/erase`, { confirm: "ana@b.mx" });
    const actions = w.audit.list().map((e) => e.action);
    assert.deepEqual(actions.slice(0, 2), ["user_erased", "user_deactivated"]);
    assert.equal((await w.http.post(`/admin/users/${w.ana.id}/erase`, { confirm: "ana@b.mx" })).status, 422);
  });

  it("no se puede eliminar al último administrador activo", async () => {
    const w = setup();
    const res = await w.http.post(`/admin/users/${w.admin.id}/erase`, { confirm: "admin@b.mx" });
    assert.equal(res.status, 422);
  });
});

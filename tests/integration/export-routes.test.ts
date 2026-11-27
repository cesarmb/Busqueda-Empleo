import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Vacancy } from "../../src/domain/vacancy.js";
import type { SheetsExport } from "../../src/export/sheets-export.js";
import { createExportsRepo } from "../../src/storage/repositories/exports.js";
import { createPortalsRepo } from "../../src/storage/repositories/portals.js";
import { createSearchesRepo } from "../../src/storage/repositories/searches.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { createVacanciesRepo } from "../../src/storage/repositories/vacancies.js";
import { registerExportRoutes } from "../../src/web/handlers/export.js";
import { registerSearchRoutes } from "../../src/web/handlers/search.js";
import { createRouter } from "../../src/web/router.js";
import { createSessionStore, SESSION_COOKIE } from "../../src/web/session.js";
import { appRequest, cookieFrom } from "../helpers/app.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";
import { readZip } from "../helpers/zip.js";

function vacancy(n: number): Vacancy {
  return {
    title: `Puesto ${n}`,
    company: `Empresa ${n}`,
    link: `https://example.com/${n}`,
    modality: "Remoto",
    location: "México",
    salary: null,
    publishedOn: "2026-11-20",
    publishedApprox: false,
    topic: "java",
    english: "No verificado",
    portals: ["occ"],
    applicants: null,
    description: null,
  };
}

function setup(opts: { connected?: boolean; sheetsResult?: SheetsExport } = {}) {
  const db = freshDb();
  const clock = new FakeClock("2026-11-27T18:05:00.000Z");
  const ids = new SequentialIdGenerator();
  const users = createUsersRepo(db, clock, ids);
  const sessions = createSessionStore({ db, clock, random: new FakeRandom(), users, secureCookies: false });
  const searches = createSearchesRepo(db, clock, ids);
  const vacancies = createVacanciesRepo(db, ids);
  const exports = createExportsRepo(db, clock, ids);
  const router = createRouter({
    resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
  });
  const sheetCalls: { refreshToken: string; title: string; rows: number }[] = [];
  const expired: string[] = [];
  let sheetN = 0;
  registerExportRoutes(router, {
    searches,
    vacancies,
    exports,
    clock,
    sheetsTokenFor: () => (opts.connected === false ? undefined : "1//refresh"),
    exportSheets: async (refreshToken, input) => {
      sheetCalls.push({ refreshToken, title: input.title, rows: input.rows.length });
      sheetN += 1;
      return (
        opts.sheetsResult ?? { ok: true, url: `https://docs.google.com/spreadsheets/d/hoja${sheetN}/edit` }
      );
    },
    markSheetsExpired: (userId) => expired.push(userId),
  });
  registerSearchRoutes(router, {
    searches,
    vacancies,
    portals: createPortalsRepo(db),
    queue: { kick: () => {}, cancel: () => true },
    clock,
    exportsFor: (jobId) => exports.list(jobId),
  });
  const user = users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
  const s = sessions.create(user.id);
  const job = searches.create({
    userId: user.id,
    filters: {
      topics: ["java", "IA"],
      windowDays: 30,
      modalities: ["remote"],
      location: "CDMX",
      salaryFloor: null,
    },
    portals: ["occ"],
    withRanking: false,
  });
  searches.setStatus(job.id, "running");
  searches.setStatus(job.id, "done");
  return {
    router,
    vacancies,
    exports,
    job,
    sheetCalls,
    expired,
    userId: user.id,
    cookie: cookieFrom(s.setCookie),
    csrf: s.csrfToken,
  };
}

describe("rutas de exportación", () => {
  it("el Excel incluye todas las filas, no solo la página visible", async () => {
    const w = setup();
    w.vacancies.merge(
      w.job.id,
      Array.from({ length: 120 }, (_, i) => vacancy(i + 1)),
    );
    const res = await w.router.handle(
      appRequest("GET", `/search/${w.job.id}/export.xlsx`, { cookie: w.cookie }),
    );
    assert.equal(res.status, 200);
    assert.equal(
      res.headers["content-type"],
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    assert.equal(
      res.headers["content-disposition"],
      'attachment; filename="vacantes-java-ia-2026-11-27.xlsx"',
    );
    const sheet = readZip(res.body as Uint8Array).get("xl/worksheets/sheet1.xml") ?? "";
    assert.equal((sheet.match(/<row /g) ?? []).length, 121, "encabezados + 120 filas");
    assert.deepEqual(
      w.exports.list(w.job.id).map((e) => e.kind),
      ["xlsx"],
    );
  });

  it("sin resultados responde 409 y la vista deshabilita los botones", async () => {
    const w = setup();
    const xlsx = await w.router.handle(
      appRequest("GET", `/search/${w.job.id}/export.xlsx`, { cookie: w.cookie }),
    );
    assert.equal(xlsx.status, 409);
    const sheets = await w.router.handle(
      appRequest("POST", `/search/${w.job.id}/export/sheets`, { cookie: w.cookie, form: { _csrf: w.csrf } }),
    );
    assert.equal(sheets.status, 409);
    const body = String(
      (await w.router.handle(appRequest("GET", `/search/${w.job.id}`, { cookie: w.cookie }))).body,
    );
    assert.match(body, /<button[^>]*disabled[^>]*>Descargar Excel<\/button>/);
    assert.match(body, /<button[^>]*disabled[^>]*>Exportar a Google Sheets<\/button>/);
  });

  it("cada exportación a Google Sheets crea una hoja nueva y queda registrada", async () => {
    const w = setup();
    w.vacancies.merge(w.job.id, [vacancy(1), vacancy(2)]);
    for (let i = 0; i < 2; i += 1) {
      const res = await w.router.handle(
        appRequest("POST", `/search/${w.job.id}/export/sheets`, {
          cookie: w.cookie,
          form: { _csrf: w.csrf },
        }),
      );
      assert.equal(res.status, 303);
      assert.equal(res.headers.location, `/search/${w.job.id}`);
    }
    assert.deepEqual(w.sheetCalls, [
      { refreshToken: "1//refresh", title: "java, IA - 2026-11-27 12:05", rows: 2 },
      { refreshToken: "1//refresh", title: "java, IA - 2026-11-27 12:05", rows: 2 },
    ]);
    const urls = w.exports.list(w.job.id).map((e) => e.sheetUrl);
    assert.deepEqual(urls, [
      "https://docs.google.com/spreadsheets/d/hoja1/edit",
      "https://docs.google.com/spreadsheets/d/hoja2/edit",
    ]);
    const body = String(
      (await w.router.handle(appRequest("GET", `/search/${w.job.id}`, { cookie: w.cookie }))).body,
    );
    assert.ok(body.includes('href="https://docs.google.com/spreadsheets/d/hoja2/edit"'), "muestra el enlace");
  });

  it("sin Google Sheets conectado responde 412 y pide conectarlo, sin perder los resultados", async () => {
    const w = setup({ connected: false });
    w.vacancies.merge(w.job.id, [vacancy(1)]);
    const res = await w.router.handle(
      appRequest("POST", `/search/${w.job.id}/export/sheets`, { cookie: w.cookie, form: { _csrf: w.csrf } }),
    );
    assert.equal(res.status, 412);
    assert.match(String(res.body), /href="\/connect"/);
    assert.match(String(res.body), new RegExp(`href="/search/${w.job.id}"`));
    assert.equal(w.vacancies.count(w.job.id), 1);
    assert.equal(w.sheetCalls.length, 0);
  });

  it("si Google rechaza la conexión la marca caducada y pide reconectarla", async () => {
    const w = setup({ sheetsResult: { ok: false, error: "expired" } });
    w.vacancies.merge(w.job.id, [vacancy(1)]);
    const res = await w.router.handle(
      appRequest("POST", `/search/${w.job.id}/export/sheets`, { cookie: w.cookie, form: { _csrf: w.csrf } }),
    );
    assert.equal(res.status, 409);
    assert.match(String(res.body), /Vuelve a conectar Google Sheets/);
    assert.deepEqual(w.expired, [w.userId]);
    assert.deepEqual(w.exports.list(w.job.id), []);
  });
});

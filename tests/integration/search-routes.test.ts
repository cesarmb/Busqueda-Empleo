import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Vacancy } from "../../src/domain/vacancy.js";
import { createPortalsRepo } from "../../src/storage/repositories/portals.js";
import { createSearchesRepo } from "../../src/storage/repositories/searches.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { createVacanciesRepo } from "../../src/storage/repositories/vacancies.js";
import { type RankingPanel, registerSearchRoutes } from "../../src/web/handlers/search.js";
import { createRouter } from "../../src/web/router.js";
import { createSessionStore, SESSION_COOKIE } from "../../src/web/session.js";
import { searchDetailPage } from "../../src/web/views/search.js";
import { appRequest, cookieFrom } from "../helpers/app.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

const DAY_MS = 86_400_000;

function setup() {
  const db = freshDb();
  const clock = new FakeClock("2026-11-27T18:00:00.000Z");
  const ids = new SequentialIdGenerator();
  const users = createUsersRepo(db, clock, ids);
  const sessions = createSessionStore({ db, clock, random: new FakeRandom(), users, secureCookies: false });
  const searches = createSearchesRepo(db, clock, ids);
  const vacancies = createVacanciesRepo(db, ids);
  const portals = createPortalsRepo(db);
  const kicked: number[] = [];
  const cancelled: string[] = [];
  const queue = {
    kick: () => kicked.push(1),
    cancel: (id: string) => {
      cancelled.push(id);
      return true;
    },
  };
  const router = createRouter({
    resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
  });
  registerSearchRoutes(router, { searches, vacancies, portals, queue, clock });

  function login(email: string) {
    const user = users.create({ email, name: email.split("@")[0] ?? "", role: "user" });
    const s = sessions.create(user.id);
    return { userId: user.id, cookie: cookieFrom(s.setCookie), csrf: s.csrfToken };
  }
  function relogin(userId: string) {
    return cookieFrom(sessions.create(userId).setCookie);
  }
  return { relogin, db, clock, searches, vacancies, portals, router, kicked, cancelled, login };
}

const FORM = { topics: "java", windowDays: "30", modalities: "remote", location: "" };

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

describe("rutas de búsqueda", () => {
  it("Buscar muestra el panel del CV: subir, conectar proveedor y consentimiento", async () => {
    const db = freshDb();
    const clock = new FakeClock();
    const ids = new SequentialIdGenerator();
    const users = createUsersRepo(db, clock, ids);
    const sessions = createSessionStore({ db, clock, random: new FakeRandom(), users, secureCookies: false });
    const router = createRouter({
      resolveSession: (req) => sessions.resolve(req.cookies.get(SESSION_COOKIE) ?? ""),
    });
    let panel: RankingPanel = { cv: undefined, provider: null, consented: false };
    registerSearchRoutes(router, {
      searches: createSearchesRepo(db, clock, ids),
      vacancies: createVacanciesRepo(db, ids),
      portals: createPortalsRepo(db),
      queue: { kick: () => {}, cancel: () => true },
      clock,
      rankingPanel: () => panel,
    });
    const user = users.create({ email: "ana@b.mx", name: "Ana", role: "user" });
    const cookie = cookieFrom(sessions.create(user.id).setCookie);
    const get = async () => String((await router.handle(appRequest("GET", "/search", { cookie }))).body);

    let body = await get();
    assert.ok(body.includes('enctype="multipart/form-data"'));
    assert.ok(body.includes('action="/cv"'));
    assert.ok(body.includes('href="/connect"'));

    panel = {
      cv: { fileName: "mi-cv.pdf", uploadedAt: "2026-11-27T18:00:00.000Z" },
      provider: "openai",
      consented: false,
    };
    body = await get();
    assert.ok(body.includes("mi-cv.pdf"));
    assert.ok(body.includes('action="/cv/delete"'));
    assert.ok(body.includes('action="/cv/consent"'));
    assert.match(body, /OpenAI/);
    assert.match(body, /store: false/, "muestra el texto completo del consentimiento");

    panel = { ...panel, consented: true };
    body = await get();
    assert.ok(body.includes('action="/cv/consent/revoke"'));
    assert.match(body, /se rankearán/);
  });

  it("POST /search crea la búsqueda con los portales seleccionados y activos y despierta la cola", async () => {
    const { router, portals, searches, kicked, login, db } = setup();
    const ana = login("ana@b.mx");
    portals.setSelection(ana.userId, ["occ", "computrabajo", "hireline"]);
    db.prepare("UPDATE portals SET active = 0 WHERE id = 'hireline'").run();
    const res = await router.handle(
      appRequest("POST", "/search", { cookie: ana.cookie, form: { ...FORM, _csrf: ana.csrf } }),
    );
    assert.equal(res.status, 303);
    const id = (res.headers.location ?? "").replace("/search/", "");
    const job = searches.get(id);
    assert.equal(job?.status, "queued");
    assert.deepEqual(job?.portals, ["occ", "computrabajo"]);
    assert.deepEqual(job?.filters.modalities, ["remote"]);
    assert.equal(job?.filters.location, "Ciudad de México");
    assert.equal(kicked.length, 1);
  });

  it("sin portales seleccionados responde 422 y pide elegir en Portales", async () => {
    const { router, searches, portals, login } = setup();
    const ana = login("ana@b.mx");
    portals.setSelection(ana.userId, []);
    const res = await router.handle(
      appRequest("POST", "/search", { cookie: ana.cookie, form: { ...FORM, _csrf: ana.csrf } }),
    );
    assert.equal(res.status, 422);
    assert.match(String(res.body), /elige al menos un portal/i);
    assert.match(String(res.body), /href="\/portals"/);
    assert.equal(searches.listForUser(ana.userId, "2000-01-01").length, 0);
  });

  it("filtros inválidos responden 422 con el motivo", async () => {
    const { router, portals, login } = setup();
    const ana = login("ana@b.mx");
    portals.setSelection(ana.userId, ["occ"]);
    const res = await router.handle(
      appRequest("POST", "/search", {
        cookie: ana.cookie,
        form: { ...FORM, windowDays: "3", _csrf: ana.csrf },
      }),
    );
    assert.equal(res.status, 422);
    assert.match(String(res.body), /1, 7, 15 o 30/);
  });

  it("con 2 búsquedas en curso responde 409 e indica cuáles", async () => {
    const { router, portals, searches, login } = setup();
    const ana = login("ana@b.mx");
    portals.setSelection(ana.userId, ["occ"]);
    for (let i = 0; i < 2; i += 1) {
      await router.handle(
        appRequest("POST", "/search", { cookie: ana.cookie, form: { ...FORM, _csrf: ana.csrf } }),
      );
    }
    const res = await router.handle(
      appRequest("POST", "/search", { cookie: ana.cookie, form: { ...FORM, _csrf: ana.csrf } }),
    );
    assert.equal(res.status, 409);
    for (const job of searches.listForUser(ana.userId, "2000-01-01")) {
      assert.ok(String(res.body).includes(`/search/${job.id}`));
    }
  });

  it("la búsqueda de otro usuario responde 404 en todas sus rutas", async () => {
    const { router, searches, login, cancelled } = setup();
    const ana = login("ana@b.mx");
    const beto = login("beto@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["java"],
        windowDays: 30,
        modalities: ["remote"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["occ"],
      withRanking: false,
    });
    for (const path of [`/search/${job.id}`, `/search/${job.id}/progress`]) {
      const res = await router.handle(appRequest("GET", path, { cookie: beto.cookie }));
      assert.equal(res.status, 404, path);
    }
    const res = await router.handle(
      appRequest("POST", `/search/${job.id}/cancel`, { cookie: beto.cookie, form: { _csrf: beto.csrf } }),
    );
    assert.equal(res.status, 404);
    assert.deepEqual(cancelled, []);
  });

  it("GET /search/:id/progress devuelve el JSON del contrato", async () => {
    const { router, searches, login } = setup();
    const ana = login("ana@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["java"],
        windowDays: 30,
        modalities: ["remote"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["occ", "computrabajo"],
      withRanking: false,
    });
    searches.setProgress(job.id, [
      { id: "occ", state: "failed", count: 0, error: "Bloqueado" },
      { id: "computrabajo", state: "running", count: 7 },
    ]);
    const res = await router.handle(appRequest("GET", `/search/${job.id}/progress`, { cookie: ana.cookie }));
    assert.equal(res.status, 200);
    assert.match(res.headers["content-type"] ?? "", /application\/json/);
    assert.deepEqual(JSON.parse(String(res.body)), {
      status: "queued",
      portals: [
        { id: "occ", state: "failed", count: 0, error: "Bloqueado" },
        { id: "computrabajo", state: "running", count: 7 },
      ],
      rankingStatus: "none",
      results: 0,
      ranking: { scored: 0, startedAt: null },
    });
  });

  it("mientras la IA califica, la página muestra el panel con proveedor, barra, contador y reloj", async () => {
    const { router, searches, vacancies, clock, login } = setup();
    const ana = login("ana@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["java"],
        windowDays: 30,
        modalities: ["remote"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["occ"],
      withRanking: true,
      rankingProvider: "gemini",
    });
    vacancies.merge(job.id, [vacancy(1), vacancy(2), vacancy(3)]);
    searches.setStatus(job.id, "running");
    searches.setStatus(job.id, "done");
    searches.setRanking(job.id, "pending", "gemini", null);
    const [first] = vacancies.all(job.id);
    vacancies.saveScores(job.id, [{ vacancyId: first?.id ?? "", score: 80, why: "Java", source: "card" }]);

    const progress = JSON.parse(
      String(
        (await router.handle(appRequest("GET", `/search/${job.id}/progress`, { cookie: ana.cookie }))).body,
      ),
    );
    assert.deepEqual(progress.ranking, { scored: 1, startedAt: clock.now().toISOString() });

    const body = String(
      (await router.handle(appRequest("GET", `/search/${job.id}`, { cookie: ana.cookie }))).body,
    );
    assert.ok(body.includes('<section class="ai-work" id="ranking-progress"'), "panel del ranking");
    assert.ok(body.includes("Analizando con Gemini"));
    assert.ok(body.includes('<progress class="ai-bar" id="ranking-bar" value="1" max="3"'));
    assert.ok(
      body.includes('<span id="ranking-count" aria-live="polite">1 de 3 vacantes calificadas</span>'),
    );
    assert.ok(body.includes(`data-started-at="${clock.now().toISOString()}"`));
    assert.ok(body.includes("Calculando el ranking con tu CV"));

    searches.setRanking(job.id, "done", "gemini", null);
    const done = String(
      (await router.handle(appRequest("GET", `/search/${job.id}`, { cookie: ana.cookie }))).body,
    );
    assert.ok(!done.includes("ranking-progress"), "al terminar se quita el panel");
  });

  it("el avance es una consola: hora de inicio y hora de México en que terminó cada portal", async () => {
    const { router, searches, login } = setup();
    const ana = login("ana@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["ia"],
        windowDays: 30,
        modalities: ["remote"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["indeed", "linkedin"],
      withRanking: false,
    });
    searches.setStatus(job.id, "running");
    searches.setProgress(job.id, [
      { id: "indeed", state: "ok", count: 27, finishedAt: "2026-11-27T18:00:11.000Z" },
      { id: "linkedin", state: "running", count: 0 },
    ]);
    const body = String(
      (await router.handle(appRequest("GET", `/search/${job.id}`, { cookie: ana.cookie }))).body,
    );
    assert.match(body, /<ol class="console" id="search-progress"/);
    // El reloj de la prueba creó la búsqueda a las 18:00Z: las 12:00:00 en la Ciudad de México.
    assert.match(body, /<span class="time">12:00:00<\/span>\s*<span class="who">búsqueda<\/span>/);
    assert.match(body, /data-portal="indeed"[\s\S]*?<span class="time">12:00:11<\/span>/);
    assert.match(body, /data-portal="linkedin"[\s\S]*?<span class="time"><\/span>/);
  });

  it("las fechas del historial y de las hojas exportadas van en hora de México, no en UTC", async () => {
    const { router, searches, login } = setup();
    const ana = login("ana@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["java"],
        windowDays: 30,
        modalities: ["remote"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["computrabajo"],
      withRanking: false,
    });
    searches.setStatus(job.id, "done");
    // El reloj de la prueba marca 2026-11-27T18:00Z: en la Ciudad de México son las 12:00.
    const history = String((await router.handle(appRequest("GET", "/search", { cookie: ana.cookie }))).body);
    assert.match(history, /2026-11-27 12:00/);
    assert.doesNotMatch(history, /2026-11-27 18:00/);

    const detail = searchDetailPage({
      session: {
        user: { id: "u", name: "Ana", email: "ana@b.mx", role: "user" },
        sections: ["search"],
        csrfToken: "t",
      },
      job: { ...job, status: "done" },
      exports: [
        {
          id: "e1",
          kind: "google_sheets",
          sheetUrl: "https://docs.google.com/x",
          createdAt: "2026-11-27T22:10:00.000Z",
        },
      ],
      rows: [],
      page: 1,
      pageSize: 50,
      total: 0,
    });
    assert.match(String(detail), /Hoja exportada el\s+2026-11-27 16:10/);
  });

  it("mientras la búsqueda corre, la página dice cuántos resultados ya muestra para avisar de los nuevos", async () => {
    const { router, searches, login } = setup();
    const ana = login("ana@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["java"],
        windowDays: 30,
        modalities: ["remote"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["computrabajo"],
      withRanking: false,
    });
    searches.setStatus(job.id, "running");
    const body = String(
      (await router.handle(appRequest("GET", `/search/${job.id}`, { cookie: ana.cookie }))).body,
    );
    assert.match(body, /id="search-progress"[^>]*data-shown-results="0"/);
    assert.match(body, /<p id="new-results" hidden><a href="\/search\/[^"]+" id="new-results-text">/);
  });

  it("POST /search/:id/cancel cancela en la cola y vuelve a la búsqueda", async () => {
    const { router, searches, login, cancelled } = setup();
    const ana = login("ana@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["java"],
        windowDays: 30,
        modalities: ["remote"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["occ"],
      withRanking: false,
    });
    const res = await router.handle(
      appRequest("POST", `/search/${job.id}/cancel`, { cookie: ana.cookie, form: { _csrf: ana.csrf } }),
    );
    assert.equal(res.status, 303);
    assert.equal(res.headers.location, `/search/${job.id}`);
    assert.deepEqual(cancelled, [job.id]);
  });

  it("el historial muestra solo las búsquedas propias de los últimos 30 días", async () => {
    const { router, searches, login, clock, relogin } = setup();
    const filters = {
      topics: ["java"],
      windowDays: 30 as const,
      modalities: ["remote" as const],
      location: "CDMX",
      salaryFloor: null,
    };
    const ana = login("ana@b.mx");
    const old = searches.create({ userId: ana.userId, filters, portals: ["occ"], withRanking: false });
    clock.advance(31 * DAY_MS);
    const cookie = relogin(ana.userId);
    const beto = login("beto@b.mx");
    const mine = searches.create({ userId: ana.userId, filters, portals: ["occ"], withRanking: false });
    const theirs = searches.create({ userId: beto.userId, filters, portals: ["occ"], withRanking: false });
    const oldMine = searches.create({ userId: ana.userId, filters, portals: ["occ"], withRanking: false });
    const res = await router.handle(appRequest("GET", "/search", { cookie }));
    assert.equal(res.status, 200);
    const body = String(res.body);
    assert.ok(body.includes(`/search/${mine.id}`));
    assert.ok(body.includes(`/search/${oldMine.id}`));
    assert.ok(!body.includes(`/search/${theirs.id}`));
    assert.ok(!body.includes(`/search/${old.id}`));
    assert.match(body, /name="topics"/);
  });

  it("muestra 50 filas por página con anterior, siguiente y total", async () => {
    const { router, searches, vacancies, login } = setup();
    const ana = login("ana@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["java"],
        windowDays: 30,
        modalities: ["remote"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["occ"],
      withRanking: false,
    });
    vacancies.merge(
      job.id,
      Array.from({ length: 120 }, (_, i) => vacancy(i + 1)),
    );
    searches.setStatus(job.id, "running");
    searches.setStatus(job.id, "done");

    const rows = (body: string) => (body.match(/<tr class="result">/g) ?? []).length;
    const p2 = String(
      (await router.handle(appRequest("GET", `/search/${job.id}?page=2`, { cookie: ana.cookie }))).body,
    );
    assert.equal(rows(p2), 50);
    assert.match(p2, /51–100 de 120/);
    assert.match(p2, new RegExp(`href="/search/${job.id}\\?page=1"`));
    assert.match(p2, new RegExp(`href="/search/${job.id}\\?page=3"`));
    const p3 = String(
      (await router.handle(appRequest("GET", `/search/${job.id}?page=3`, { cookie: ana.cookie }))).body,
    );
    assert.equal(rows(p3), 20);
    assert.doesNotMatch(p3, /\?page=4/);
    assert.match(p3, /Puesto/);
    assert.match(p3, /Publicada/);
  });

  it("el puesto es el enlace a la vacante y ya no hay columna Link", async () => {
    const { router, searches, vacancies, login } = setup();
    const ana = login("ana@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["java"],
        windowDays: 30,
        modalities: ["remote"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["occ"],
      withRanking: false,
    });
    vacancies.merge(job.id, [vacancy(7)]);
    searches.setStatus(job.id, "running");
    searches.setStatus(job.id, "done");
    const body = String(
      (await router.handle(appRequest("GET", `/search/${job.id}`, { cookie: ana.cookie }))).body,
    );
    assert.match(
      body,
      /<td class="title"><a href="https:\/\/example\.com\/7" rel="noopener noreferrer" target="_blank">Puesto 7<span class="visually-hidden"> \(se abre en otra pestaña\)<\/span><\/a><\/td>/,
    );
    assert.doesNotMatch(body, /<th>Link<\/th>/);
    assert.doesNotMatch(body, /Ver vacante/);
  });

  it("una búsqueda terminada sin resultados sugiere ampliar filtros y avisa qué portal falló", async () => {
    const { router, searches, login } = setup();
    const ana = login("ana@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["cobol"],
        windowDays: 1,
        modalities: ["remote"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["occ", "computrabajo"],
      withRanking: false,
    });
    searches.setProgress(job.id, [
      { id: "occ", state: "failed", count: 0, error: "El portal bloqueó la consulta" },
      { id: "computrabajo", state: "ok", count: 0 },
    ]);
    searches.setStatus(job.id, "running");
    searches.setStatus(job.id, "done_with_failures");
    const body = String(
      (await router.handle(appRequest("GET", `/search/${job.id}`, { cookie: ana.cookie }))).body,
    );
    assert.match(body, /sin resultados/i);
    assert.match(body, /ampl/i);
    assert.match(body, /OCC.*bloqueó la consulta/s);
  });

  it("mientras busca: barra por portal y avance general; al terminar se quitan el panel general y el botón", async () => {
    const { router, searches, login } = setup();
    const ana = login("ana@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["java"],
        windowDays: 7,
        modalities: ["remote"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["occ", "indeed", "computrabajo"],
      withRanking: false,
      rankingProvider: null,
    });
    searches.setStatus(job.id, "running");
    searches.setProgress(job.id, [
      { id: "occ", state: "pending", count: 0 },
      { id: "indeed", state: "ok", count: 42, finishedAt: "2026-11-27T18:01:00.000Z" },
      { id: "computrabajo", state: "running", count: 61 },
    ]);
    const body = String(
      (await router.handle(appRequest("GET", `/search/${job.id}`, { cookie: ana.cookie }))).body,
    );
    assert.match(
      body,
      /data-portal="indeed">[\s\S]*?<span class="portal-bar ok" role="img" aria-label="terminado"><\/span><\/li>/,
    );
    assert.match(
      body,
      /data-portal="computrabajo">[\s\S]*?<span class="portal-bar running" role="img" aria-label="buscando"><\/span>/,
    );
    assert.match(
      body,
      /data-portal="occ">[\s\S]*?<span class="portal-bar pending" role="img" aria-label="en espera"><\/span>/,
    );
    assert.ok(
      body.includes('<section class="search-work" id="search-work" aria-labelledby="search-work-title">'),
    );
    assert.ok(body.includes("Buscando en 3 portales"));
    assert.ok(
      body.includes(
        '<progress class="ai-bar" id="search-bar" value="1" max="3" aria-labelledby="search-work-title">',
      ),
    );
    assert.ok(body.includes('<strong id="search-done">1 de 3</strong> portales terminados'));
    assert.ok(body.includes('<span id="search-found">103</span> vacantes encontradas hasta ahora'));
    assert.ok(body.includes(`id="search-elapsed" data-started-at="${job.createdAt}"`));
    assert.ok(
      body.indexOf("search-work") < body.indexOf("Cancelar búsqueda"),
      "va antes del botón de cancelar",
    );

    searches.setStatus(job.id, "done");
    const done = String(
      (await router.handle(appRequest("GET", `/search/${job.id}`, { cookie: ana.cookie }))).body,
    );
    assert.ok(!done.includes("search-work"), "al terminar se quita el panel general");
  });

  it("005: las vacantes de Google Empleos muestran su bolsa y el enlace de respaldo; sin enlace, 'buscar en Google'", async () => {
    const { router, searches, vacancies, login } = setup();
    const ana = login("ana@b.mx");
    const job = searches.create({
      userId: ana.userId,
      filters: {
        topics: ["java"],
        windowDays: 7,
        modalities: ["onsite"],
        location: "CDMX",
        salaryFloor: null,
      },
      portals: ["google_jobs"],
      withRanking: false,
      rankingProvider: null,
    });
    searches.setStatus(job.id, "running");
    searches.setStatus(job.id, "done");
    const search = (q: string) => `https://www.google.com/search?ibp=htl;jobs&q=${encodeURIComponent(q)}`;
    vacancies.merge(job.id, [
      {
        ...vacancy(1),
        title: "Java con bolsa",
        portals: ["google_jobs"],
        link: "https://www.google.com/goto?url=CAES-1",
        via: "JobLeads",
        fallbackLink: search("Java con bolsa Empresa 1"),
      },
      {
        ...vacancy(2),
        title: "Java sin enlace",
        portals: ["google_jobs"],
        link: search("Java sin enlace Empresa 2"),
        via: "JobLeads",
        fallbackLink: null,
      },
    ]);
    const body = String(
      (await router.handle(appRequest("GET", `/search/${job.id}`, { cookie: ana.cookie }))).body,
    );
    assert.ok(body.includes("Google Empleos · vía JobLeads"));
    assert.ok(
      body.includes(
        `<a class="fallback" href="${search("Java con bolsa Empresa 1").replace(/&/g, "&amp;")}" rel="noopener noreferrer" target="_blank">buscar en Google<span class="visually-hidden"> (se abre en otra pestaña)</span></a>`,
      ),
      "respaldo junto al puesto",
    );
    assert.match(
      body,
      /Java sin enlace<span class="visually-hidden"> \(se abre en otra pestaña\)<\/span><\/a> <span class="tag">buscar en Google<\/span>/,
    );
  });
});

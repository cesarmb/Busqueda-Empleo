// T129: accesibilidad básica de todas las pantallas: idioma, un solo h1, salto al contenido, campos con
// etiqueta, botones con texto y menú lateral navegable con teclado (enlaces reales).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { type HTMLElement, parse } from "node-html-parser";
import { createVacanciesRepo } from "../../src/storage/repositories/vacancies.js";
import { FakeHttpClient, response, SequentialIdGenerator } from "../helpers/fakes.js";
import { fixtureText } from "../helpers/fixture.js";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";
import { fakeStudioWriter } from "../helpers/studio-writer.js";

function problems(page: string, body: string): string[] {
  const root = parse(body);
  const found: string[] = [];
  const say = (msg: string) => found.push(`${page}: ${msg}`);

  if (root.querySelector("html")?.getAttribute("lang") !== "es") say("falta lang=es");
  if (root.querySelectorAll("h1").length !== 1) say(`tiene ${root.querySelectorAll("h1").length} h1`);
  const main = root.querySelector("main");
  if (main === null) say("falta <main>");

  const labelled = new Set(root.querySelectorAll("label[for]").map((l) => l.getAttribute("for")));
  const insideLabel = (el: HTMLElement): boolean => {
    for (let p = el.parentNode; p !== null; p = p.parentNode) if (p.rawTagName === "label") return true;
    return false;
  };
  for (const field of root.querySelectorAll("input, select, textarea")) {
    const type = field.getAttribute("type") ?? "text";
    if (field.rawTagName === "input" && ["hidden", "submit", "button"].includes(type)) continue;
    const id = field.getAttribute("id");
    const ok =
      insideLabel(field) ||
      (id !== undefined && labelled.has(id)) ||
      (field.getAttribute("aria-label") ?? "").trim() !== "";
    if (!ok) say(`campo sin etiqueta: ${field.toString().slice(0, 80)}`);
  }
  for (const button of root.querySelectorAll("button")) {
    if (button.text.trim() === "" && (button.getAttribute("aria-label") ?? "") === "") say("botón sin texto");
  }
  for (const img of root.querySelectorAll("img"))
    if (img.getAttribute("alt") === undefined) say("imagen sin alt");

  const nav = root.querySelector("nav.sidebar");
  if (nav !== null) {
    const skip = root.querySelector("a.skip-link");
    if (skip === null || skip.getAttribute("href") !== "#contenido")
      say("falta el enlace para saltar al contenido");
    if (main?.getAttribute("id") !== "contenido") say("<main> sin id=contenido");
    if (nav.querySelectorAll("a[href]").length === 0) say("el menú lateral no tiene enlaces");
    if (nav.querySelector("[tabindex='-1']") !== null)
      say("hay elementos del menú fuera del orden del teclado");
  }
  return found;
}

describe("accesibilidad básica de las pantallas", () => {
  it("todas las pantallas cumplen la revisión", async () => {
    const w = fullApp();
    const admin = await w.login(ADMIN_EMAIL);
    await admin.post("/admin/users", { email: "ana@b.mx", name: "Ana", role: "user" });
    const ana = w.db.prepare("SELECT id FROM users WHERE email = 'ana@b.mx'").get()?.id;
    const created = await admin.post("/search", { topics: "java", windowDays: "30", modalities: "remote" });

    const pages: [string, string][] = [
      ["/login", String((await w.anonymous.get("/login")).body)],
      ["/", String((await admin.get("/")).body)],
      ["/search", String((await admin.get("/search")).body)],
      ["/search/:id", String((await admin.get(String(created.headers.location))).body)],
      ["/portals", String((await admin.get("/portals")).body)],
      ["/connect", String((await admin.get("/connect")).body)],
      ["/admin/portals", String((await admin.get("/admin/portals")).body)],
      ["/admin/users", String((await admin.get("/admin/users")).body)],
      ["/admin/users/:id/erase", String((await admin.get(`/admin/users/${ana}/erase`)).body)],
    ];
    // 002: las tres fases del estudio, con voz, historias, plan y un borrador en Creación y otro en Calidad.
    await admin.post("/linkedin/voice", { whoIAm: "Desarrollador Java", wordsIUse: "Java" });
    await admin.post("/linkedin/stories", { topic: "number", answer: "45 a 6 minutos" });
    const idea = await admin.post("/linkedin/drafts", { idea: "Mi idea", formula: "F4", language: "es" });
    const inQuality = await admin.post("/linkedin/drafts", {
      destination: "quality",
      text: "En el mundo actual, la sinergia lo es todo — sin duda. Hoy cerré 3 entrevistas.",
    });
    pages.push(
      ["/linkedin (Estrategia)", String((await admin.get("/linkedin?phase=strategy")).body)],
      ["/linkedin (Creación)", String((await admin.get(String(idea.headers.location))).body)],
      ["/linkedin (Calidad)", String((await admin.get(String(inQuality.headers.location))).body)],
    );
    const anaClient = await w.login("ana@b.mx");
    pages.push(["403", String((await anaClient.get("/admin/users")).body)]);

    const all = pages.flatMap(([name, body]) => problems(name, body));
    assert.deepEqual(all, []);
  });

  it("estudio: foco visible, resaltado leído como texto y contraste de los colores nuevos", async () => {
    const css = readFileSync(fileURLToPath(new URL("../../../public/css/app.css", import.meta.url)), "utf8");
    for (const target of ["button", "a", "input", "select", "textarea", "summary"])
      assert.match(css, new RegExp(`(^|[,\\s])${target}:focus-visible`, "m"), `foco visible en ${target}`);

    const w = fullApp();
    const admin = await w.login(ADMIN_EMAIL);
    const res = await admin.post("/linkedin/drafts", {
      destination: "quality",
      text: "En el mundo actual, la sinergia lo es todo — sin duda. Hoy cerré 3 entrevistas.",
    });
    const root = parse(String((await admin.get(String(res.headers.location))).body));
    const layer = root.querySelector("#quality-marks");
    assert.equal(layer?.getAttribute("aria-hidden"), "true", "la capa de color es decorativa");
    const list = root.querySelector("#quality-findings");
    assert.ok(list !== null, "hay una lista de hallazgos");
    assert.equal(list?.getAttribute("aria-live"), "polite");
    assert.ok((list?.querySelectorAll("li").length ?? 0) > 0, "la lista trae lo marcado");
    assert.match(list?.text ?? "", /—|raya/i, "nombra la raya larga");

    // Contraste WCAG AA (4.5:1) de los colores de texto nuevos sobre las superficies del sitio.
    const vars = Object.fromEntries(
      [...css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]),
    );
    for (const [fg, bg] of [
      ["accent", "surface"],
      ["accent", "bg"],
      ["muted", "surface"],
      ["muted", "surface-2"],
      ["text", "surface-2"],
    ] as const) {
      const ratio = contrast(String(vars[fg]), String(vars[bg]));
      assert.ok(ratio >= 4.5, `${fg} sobre ${bg}: ${ratio.toFixed(2)}`);
    }
  });

  it("003: confirmar programación, Comunidad y Métricas pasan la revisión; lo que cuesta lleva 💲 y lo que publica lo avisa (FR-027)", async () => {
    const PUBLORA = "https://api.publora.com/api/v1";
    const http = new FakeHttpClient().on(
      `${PUBLORA}/platform-connections`,
      response(200, fixtureText("publora/platform-connections.json")),
    );
    const w = fullApp({ http });
    const admin = await w.login(ADMIN_EMAIL);
    await admin.post("/connect/publora", { key: "sk_publora_prueba" });
    await admin.post("/connect/publora/account", { platformId: "linkedin-Ab12Cd34" });
    const text = "Hace 30 días dejé de aplicar a ciegas. Armé un portal que compara 215 vacantes con mi CV.";
    const created = await admin.post("/linkedin/drafts", { destination: "quality", text });
    const id = new URL(String(created.headers.location), "http://x").searchParams.get("draft") ?? "";
    await admin.post(`/linkedin/drafts/${id}/approve-exception`, { text, reason: "Lo reviso yo, va así." });
    const confirm = String((await admin.get(`/linkedin?phase=quality&draft=${id}&schedule=1`)).body);

    // Un post publicado con su URN, con una persona que interactuó y un comentario recibido.
    const now = w.clock.now().toISOString();
    w.db
      .prepare(
        `INSERT INTO studio_schedules (id, user_id, draft_id, post_group_id, scheduled_at, status, idempotency_key, posted_urn, permalink, published_at, created_at, updated_at)
         SELECT 'sch1', user_id, id, 'pg', ?, 'published', 'k', 'urn:li:share:7300000000000000001', 'https://www.linkedin.com/feed/update/urn:li:share:7300000000000000001/', ?, ?, ? FROM studio_drafts WHERE id = ?`,
      )
      .run(now, now, now, now, id);
    w.db.prepare("UPDATE studio_drafts SET status = 'published' WHERE id = ?").run(id);
    const pages: [string, string][] = [
      ["confirmar programación", confirm],
      ["Comunidad", String((await admin.get("/linkedin?phase=community")).body)],
      ["Métricas", String((await admin.get("/linkedin?phase=metrics")).body)],
    ];
    assert.deepEqual(
      pages.flatMap(([name, body]) => problems(name, body)),
      [],
    );

    const COSTLY =
      /\/linkedin\/(community\/(draft|fetch-post|account-posts)|drafts\/[^/]+\/(comments|metrics\/apify|engagers(\/classify)?|generate)|received\/[^/]+\/reply|interview)$/;
    const PUBLISHES = /\/linkedin\/(drafts\/[^/]+\/schedule|interactions\/[^/]+\/publish)$/;
    for (const [name, body] of pages) {
      const root = parse(body);
      for (const form of root.querySelectorAll("form")) {
        for (const button of form.querySelectorAll("button")) {
          const action = button.getAttribute("formaction") ?? form.getAttribute("action") ?? "";
          if (COSTLY.test(action))
            assert.match(button.text, /💲/, `${name}: "${button.text.trim()}" cuesta y no lo dice`);
          if (PUBLISHES.test(action))
            assert.match(body, /se publica en LinkedIn/, `${name}: publica sin avisar`);
        }
      }
    }
  });

  it("004: Conectar con OpenRouter sin conectar y conectado, y su guía, pasan la revisión (FR-017)", async () => {
    const OR = "https://openrouter.ai/api/v1";
    const http = new FakeHttpClient()
      .on(`${OR}/key`, response(200, fixtureText("openrouter/key.json")))
      .on(`${OR}/models/acme/lector-1/endpoints`, response(200, fixtureText("openrouter/endpoints-ok.json")))
      .on(`${OR}/endpoints/zdr`, response(200, fixtureText("openrouter/zdr.json")));
    const w = fullApp({ http });
    const admin = await w.login(ADMIN_EMAIL);
    const before = String((await admin.get("/connect")).body);
    assert.equal(
      (await admin.post("/connect/ai/openrouter", { key: "sk-or-v1-prueba", model: "acme/lector-1" })).status,
      303,
    );
    const pages: [string, string][] = [
      ["Conectar sin OpenRouter", before],
      ["Conectar con OpenRouter", String((await admin.get("/connect")).body)],
      ["guía de OpenRouter", String((await admin.get("/connect/guide/openrouter")).body)],
    ];
    assert.deepEqual(
      pages.flatMap(([name, body]) => problems(name, body)),
      [],
    );
  });

  it("005: Portales con Google Empleos y la tabla con sus vacantes pasan la revisión (FR-014)", async () => {
    const w = fullApp();
    const admin = await w.login(ADMIN_EMAIL);
    await admin.post("/portals/selection", { portalIds: "google_jobs" });
    const created = await admin.post("/search", { topics: "java", windowDays: "7", modalities: "remote" });
    const jobId = String(created.headers.location).split("/").pop() ?? "";
    const search = (q: string) => `https://www.google.com/search?ibp=htl;jobs&q=${encodeURIComponent(q)}`;
    createVacanciesRepo(w.db, new SequentialIdGenerator("v")).merge(jobId, [
      {
        title: "Java con bolsa",
        company: "Ejemplo",
        link: "https://www.google.com/goto?url=x",
        modality: "Remoto",
        location: "México",
        salary: "De $600 k a $900 k por año",
        publishedOn: "2026-12-01",
        publishedApprox: false,
        topic: "java",
        english: "No verificado",
        portals: ["google_jobs"],
        applicants: null,
        description: null,
        via: "JobLeads",
        fallbackLink: search("Java con bolsa Ejemplo"),
      },
    ]);
    const pages: [string, string][] = [
      ["Portales con Google Empleos", String((await admin.get("/portals")).body)],
      ["tabla con Google Empleos", String((await admin.get(`/search/${jobId}`)).body)],
    ];
    assert.ok(pages[1]?.[1].includes("vía JobLeads"), "la tabla trae la vacante de Google Empleos");
    assert.deepEqual(
      pages.flatMap(([name, body]) => problems(name, body)),
      [],
    );
  });
});

describe("006: accesibilidad de la Fase 0", () => {
  it("formulario, reseña, propuestas y confirmación de borrado pasan la revisión (FR-016)", async () => {
    const valid = fixtureText("studio-profile/score-valid.json");
    const writer = fakeStudioWriter({
      scoreProfile: async () => ({ ok: true, value: JSON.parse(valid) }),
      proposeProfile: async (_c, request) => ({
        ok: true,
        value: {
          proposals: request.sections.map((x, i) =>
            i === 0
              ? {
                  section: x.section,
                  current: x.current,
                  text: "",
                  humanScore: null,
                  error: "La IA se pasó del límite; vuelve a proponer.",
                }
              : { section: x.section, current: x.current, text: "Texto nuevo.", humanScore: 80 },
          ),
        },
      }),
    });
    const w = fullApp({ aiProviders: new Map([["gemini", writer]]) });
    const admin = await w.login(ADMIN_EMAIL);
    const empty = String((await admin.get("/linkedin?phase=profile")).body);
    await admin.post("/connect/ai/gemini", { key: "AIza-prueba-1234" });
    await admin.post("/linkedin/consent", {});
    await admin.post("/linkedin/profile/score", {
      confirm: "yes",
      target: "Java Senior",
      headline: "Desarrollador Java",
      about: "Soy desarrollador Java.",
      current_role: "Desarrollador en Acme.",
      skills: "Java",
    });
    await admin.post("/linkedin/profile/propose", { confirm: "yes" });
    const full = String((await admin.get("/linkedin?phase=profile")).body);
    const confirm = String((await admin.post("/linkedin/profile/delete", {})).body);
    const pages: [string, string][] = [
      ["Perfil vacío", empty],
      ["Perfil con reseña y propuestas", full],
      ["Confirmar borrado", confirm],
    ];
    assert.deepEqual(
      pages.flatMap(([name, body]) => problems(name, body)),
      [],
    );

    const root = parse(full);
    // Cada botón Copiar bloque avisa en una región aria-live que existe.
    const copy = root.querySelectorAll("button[data-copy-target]");
    assert.ok(copy.length > 0);
    for (const button of copy) {
      const status = root.getElementById(button.getAttribute("data-copy-status") ?? "");
      assert.equal(status?.getAttribute("aria-live"), "polite");
      assert.ok(root.getElementById(button.getAttribute("data-copy-target") ?? "") !== null);
    }
    // Los encabezados no saltan niveles dentro de la fase.
    const levels = root
      .querySelectorAll("section.phase h2, section.phase h3, section.phase h4, section.phase h5")
      .map((h) => Number(h.rawTagName.slice(1)));
    for (let i = 1; i < levels.length; i++)
      assert.ok((levels[i] ?? 0) - (levels[i - 1] ?? 0) <= 1, `salto de h${levels[i - 1]} a h${levels[i]}`);
    // Lo que cuesta lo dice.
    for (const form of root.querySelectorAll("form"))
      for (const button of form.querySelectorAll("button")) {
        const action = button.getAttribute("formaction") ?? form.getAttribute("action") ?? "";
        if (/\/linkedin\/profile\/(score|propose)$/.test(action)) assert.match(button.text, /💲/);
      }
    // El avance y el aviso de copiado usan --success sobre la superficie: contraste de 4.5 o más.
    const css = readFileSync("public/css/app.css", "utf8");
    const color = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`).exec(css)?.[1] ?? "#000000";
    assert.ok(contrast(color("success"), color("surface")) >= 4.5);
    assert.ok(contrast(color("success"), color("bg")) >= 4.5);
  });
});

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

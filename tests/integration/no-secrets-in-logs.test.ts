// FR-027: un flujo completo por HTTP no deja correos, llaves, tokens ni texto de CV en los registros.
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createOpenRouterProvider } from "../../src/adapters/ai/openrouter.js";
import type { PortalAdapter } from "../../src/adapters/portals/types.js";
import type { RankingProvider } from "../../src/domain/ranking-provider.js";
import { AI_CRITERIA } from "../../src/domain/studio/profile-review.js";
import type { StudioWriter } from "../../src/domain/studio/writer-port.js";
import { createAppServer } from "../../src/web/server.js";
import { FakeClock, FakeHttpClient, response } from "../helpers/fakes.js";
import { fixtureText } from "../helpers/fixture.js";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";
import { multipartBody } from "../helpers/multipart.js";

const USER_EMAIL = "ana.secreta@b.mx";
const AI_KEY = "sk-ant-api03-LLAVESECRETA1234567890";
const APIFY_TOKEN = "apify_api_TOKENSECRETO1234567890";
const REFRESH_TOKEN = "1//0gREFRESCOSECRETO1234567890";
const ACCESS_TOKEN = "ya29.a0ACCESOSECRETO1234567890";
const CV_TEXT = "EXPERIENCIA-CONFIDENCIAL-DEL-CV";
const SECRETS = [USER_EMAIL, ADMIN_EMAIL, AI_KEY, APIFY_TOKEN, REFRESH_TOKEN, ACCESS_TOKEN, CV_TEXT];

const fakeLinkedIn: PortalAdapter = {
  id: "linkedin",
  async search(query) {
    return {
      ok: true,
      vacancies: [
        {
          title: `${query.topic} Developer`,
          company: "Acme",
          link: "https://www.linkedin.com/jobs/view/1",
          location: "Ciudad de México",
          modality: "Remoto",
          salary: null,
          publishedOn: "2026-11-25",
          publishedApprox: false,
          description: "Inglés intermedio",
          applicants: null,
        },
      ],
    };
  },
};

/** Proveedor de IA que falla con un mensaje lleno de datos sensibles, como haría un SDK descuidado. */
const leakyClaude: RankingProvider = {
  id: "anthropic",
  validateKey: async () => true,
  rank: async ({ apiKey }) => {
    throw new Error(`401 invalid x-api-key ${apiKey} para ${USER_EMAIL}: ${CV_TEXT}`);
  },
};

// 002, FR-028: lo que la persona escribe en el estudio tampoco llega a los registros.
const VOICE_TEXT = "VOZ-PRIVADA-DE-ANA";
const STORY_TEXT = "HISTORIA-PRIVADA-DE-ANA";
const IDEA_TEXT = "IDEA-PRIVADA-DE-ANA";
const DRAFT_TEXT = "BORRADOR-PRIVADO-DE-ANA";
const STUDIO_SECRETS = [VOICE_TEXT, STORY_TEXT, IDEA_TEXT, DRAFT_TEXT];

/** IA del estudio que revienta con todo lo que recibió, como haría un SDK descuidado. */
const leakyStudio: RankingProvider & StudioWriter = {
  ...leakyClaude,
  draftPost: async ({ apiKey }, request) => {
    throw new Error(`fallo ${apiKey} ${request.idea} ${request.voice?.whoIAm} ${request.stories[0]?.answer}`);
  },
  draftComments: async ({ apiKey }, request) => {
    throw new Error(`fallo ${apiKey} ${request.postText} ${request.voice?.whoIAm}`);
  },
  draftReply: async ({ apiKey }, request) => {
    throw new Error(`fallo ${apiKey} ${request.commentText}`);
  },
  classifyPeople: async ({ apiKey }, request) => {
    throw new Error(`fallo ${apiKey} ${request.people[0]?.headline}`);
  },
  scoreProfile: async ({ apiKey }, request) => {
    throw new Error(`fallo ${apiKey} ${request.sections.map((x) => x.text).join(" ")}`);
  },
  proposeProfile: async ({ apiKey }, request) => {
    throw new Error(`fallo ${apiKey} ${request.sections.map((x) => x.current).join(" ")}`);
  },
  nextQuestion: async () => ({
    ok: true,
    value: { topic: "lesson", question: "¿Qué aprendiste en tu último proyecto?" },
  }),
};

async function start(ai: RankingProvider = leakyClaude) {
  const http = new FakeHttpClient()
    .on("https://api.apify.com/v2/users/me", response(200, JSON.stringify({ data: { id: "u1" } })))
    .on("https://oauth2.googleapis.com/token", response(200, JSON.stringify({ access_token: ACCESS_TOKEN })));
  const w = fullApp({
    http,
    aiProviders: new Map([[ai.id, ai]]),
    portalAdapters: [fakeLinkedIn],
  });
  // Una ruta que revienta con datos sensibles, para probar el registro de errores no atrapados.
  w.app.router.get("/revienta", "public", () => {
    throw new Error(`fallo con ${USER_EMAIL}, ${AI_KEY}, ${REFRESH_TOKEN} y ${ACCESS_TOKEN}`);
  });
  const server = createAppServer({
    router: w.app.router,
    isProduction: false,
    publicDir: fileURLToPath(new URL("../../../public/", import.meta.url)),
    logger: w.logger,
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { w, server, base, http };
}

function browser(base: string) {
  let cookie = "";
  let csrf = "";
  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetch(`${base}${path}`, {
      ...init,
      redirect: "manual",
      headers: { ...(init.headers as Record<string, string>), cookie },
    });
    const set = res.headers.get("set-cookie");
    if (set !== null) cookie = set.split(";")[0] ?? "";
    return res;
  }
  return {
    async login(email: string) {
      const startRes = await request("/auth/google/start");
      const state = new URL(startRes.headers.get("location") ?? "").searchParams.get("state") ?? "";
      await request(`/auth/google/callback?state=${state}&code=${encodeURIComponent(email)}`);
      csrf = /name="_csrf" value="([^"]+)"/.exec(await (await request("/")).text())?.[1] ?? "";
    },
    get: (path: string) => request(path),
    post: (path: string, form: Record<string, string> = {}) =>
      request(path, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ _csrf: csrf, ...form }).toString(),
      }),
    upload: (path: string, data: Uint8Array) =>
      request(path, {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=LIMITE" },
        body: Buffer.from(
          multipartBody(
            "LIMITE",
            { _csrf: csrf },
            {
              name: "cv",
              filename: "cv.pdf",
              type: "application/pdf",
              data,
            },
          ),
        ),
      }),
  };
}

describe("registros sin datos sensibles", () => {
  it("login, CV, conexiones, búsqueda con ranking fallido, exportación y un error no atrapado", async () => {
    const { w, server, base } = await start();
    try {
      const admin = browser(base);
      await admin.login(ADMIN_EMAIL);
      await admin.post("/admin/users", { email: USER_EMAIL, name: "Ana Secreta", role: "user" });

      const ana = browser(base);
      await ana.login(USER_EMAIL);
      const pdf = new TextEncoder().encode(`%PDF-1.4\n${CV_TEXT}\n%%EOF`);
      assert.equal((await ana.upload("/cv", pdf)).status, 303);
      assert.equal((await ana.post("/connect/ai/anthropic", { key: AI_KEY })).status, 303);
      assert.equal((await ana.post("/cv/consent", { provider: "anthropic" })).status, 303);
      assert.equal((await ana.post("/connect/apify", { token: APIFY_TOKEN })).status, 303);
      await ana.post("/portals/selection", { portalIds: "linkedin" });

      w.app.queue.start();
      const created = await ana.post("/search", { topics: "java", windowDays: "30", modalities: "remote" });
      assert.equal(created.status, 303);
      await w.app.queue.idle();
      const searchPath = created.headers.get("location") ?? "";
      assert.match(await (await ana.get(searchPath)).text(), /java Developer/);
      assert.equal((await ana.get(`${searchPath}/export.xlsx`)).status, 200);

      assert.equal((await fetch(`${base}/revienta`)).status, 500);
      await ana.post("/logout");

      assert.ok(w.logs.length > 0, "hubo registros que revisar");
      const all = w.logs.join("\n");
      for (const secret of SECRETS) assert.ok(!all.includes(secret), `se filtró ${secret.slice(0, 12)}…`);
      assert.match(all, /http\.unhandled/);
    } finally {
      server.close();
    }
  });

  it("estudio: voz, entrevista, generar con IA que falla, calificar y aprobar", async () => {
    const { w, server, base } = await start(leakyStudio);
    try {
      const admin = browser(base);
      await admin.login(ADMIN_EMAIL);
      await admin.post("/connect/ai/anthropic", { key: AI_KEY });
      await admin.post("/linkedin/consent", {});
      await admin.post("/linkedin/voice", { whoIAm: VOICE_TEXT, tone: "Directo" });
      assert.equal((await admin.post("/linkedin/interview", {})).status, 200);
      const next = await admin.post("/linkedin/interview", {
        topic: "lesson",
        question: "¿Qué aprendiste en tu último proyecto?",
        answer: STORY_TEXT,
      });
      assert.equal(next.status, 200);
      const created = await admin.post("/linkedin/drafts", {
        idea: IDEA_TEXT,
        formula: "F4",
        language: "es",
      });
      const id = new URL(created.headers.get("location") ?? "", base).searchParams.get("draft") ?? "";
      assert.equal((await admin.post(`/linkedin/drafts/${id}/generate`, {})).status, 503);
      const text = `${DRAFT_TEXT}. Ayer cerré 3 entrevistas en Acme. Hoy pruebo otra cosa.`;
      await admin.post(`/linkedin/drafts/${id}/to-quality`, { text });
      assert.equal((await admin.post("/linkedin/score", { text })).status, 200);
      await admin.post(`/linkedin/drafts/${id}/approve-exception`, {
        text,
        reason: `Lo apruebo: ${DRAFT_TEXT}`,
      });
      assert.equal((await admin.get(`/linkedin?phase=quality&draft=${id}`)).status, 200);
      const row = w.db.prepare("SELECT status FROM studio_drafts WHERE id = ?").get(id);
      assert.equal(row?.status, "approved", "el flujo llegó a la aprobación");
      assert.equal(
        w.db.prepare("SELECT COUNT(*) AS n FROM studio_stories").get()?.n,
        1,
        "guardó la historia",
      );
      // Una falla sin atrapar a mitad del flujo tampoco deja nada privado.
      assert.equal((await fetch(`${base}/revienta`)).status, 500);
      assert.ok(w.logs.length > 0, "hubo registros que revisar");
      const all = w.logs.join("\n");
      for (const secret of [...STUDIO_SECRETS, AI_KEY, ADMIN_EMAIL])
        assert.ok(!all.includes(secret), `se filtró ${secret.slice(0, 12)}…`);
    } finally {
      server.close();
    }
  });

  it("006: guardar y calificar el perfil (con IA que falla y con IA que responde) sin dejar el texto", async () => {
    const PROFILE_TEXT = "PERFIL-PRIVADO-DE-ANA";
    const NOTE_TEXT = "NOTA-PRIVADA-DE-LA-IA";
    const PROPOSAL_TEXT = "PROPUESTA-PRIVADA-DE-LA-IA";
    const scoring: RankingProvider & StudioWriter = {
      ...leakyStudio,
      scoreProfile: async () => ({
        ok: true,
        value: {
          criteria: AI_CRITERIA.map((id) => ({ id, points: 1, missing: NOTE_TEXT, why: NOTE_TEXT })),
        },
      }),
      proposeProfile: async (_c, request) => ({
        ok: true,
        value: {
          proposals: request.sections.map((x) => ({
            section: x.section,
            current: x.current,
            text: PROPOSAL_TEXT,
            humanScore: 80,
          })),
        },
      }),
    };
    for (const ai of [leakyStudio, scoring]) {
      const { w, server, base } = await start(ai);
      try {
        const admin = browser(base);
        await admin.login(ADMIN_EMAIL);
        await admin.post("/connect/ai/anthropic", { key: AI_KEY });
        await admin.post("/linkedin/consent", {});
        const form = {
          target: `Java Senior ${PROFILE_TEXT}`,
          headline: `Titular ${PROFILE_TEXT}`,
          about: `Acerca de ${PROFILE_TEXT}`,
        };
        assert.equal((await admin.post("/linkedin/profile", form)).status, 303);
        const scored = await admin.post("/linkedin/profile/score", { ...form, confirm: "yes" });
        assert.equal(scored.status, ai === scoring ? 303 : 503);
        const proposed = await admin.post("/linkedin/profile/propose", { confirm: "yes" });
        assert.equal(proposed.status, ai === scoring ? 303 : 409);
        assert.equal((await admin.get("/linkedin?phase=profile")).status, 200);
        const all = w.logs.join("\n");
        for (const secret of [PROFILE_TEXT, NOTE_TEXT, PROPOSAL_TEXT, AI_KEY, ADMIN_EMAIL])
          assert.ok(!all.includes(secret), `se filtró ${secret.slice(0, 12)}…`);
        if (ai === scoring) {
          const line = w.logs.find((l) => l.includes("studio.profile.score"));
          assert.ok(line !== undefined, "registra la calificación");
          assert.match(line ?? "", /"provider":"anthropic"/);
          assert.match(line ?? "", /"total":\d+/);
          assert.match(line ?? "", /"ms":\d+/);
          const proposeLine = w.logs.find((l) => l.includes("studio.profile.propose"));
          assert.match(proposeLine ?? "", /"provider":"anthropic"/);
        }
      } finally {
        server.close();
      }
    }
  });

  it("003: programar, comentar, métricas y quién interactuó, con servicios que fallan repitiendo lo recibido", async () => {
    const { w, server, base, http } = await start(leakyStudio);
    const PUBLORA_KEY = "sk_publora_LLAVESECRETA1234567890";
    const THIRD = "PERSONA-AJENA-PRIVADA";
    const echo = (status: number) => () =>
      response(status, JSON.stringify({ error: `fallo con ${PUBLORA_KEY} ${DRAFT_TEXT} ${THIRD}` }));
    const API = "https://api.publora.com/api/v1";
    http
      .on(`${API}/platform-connections`, response(200, fixtureText("publora/platform-connections.json")))
      .on(`${API}/create-post`, echo(400))
      .on(`${API}/linkedin-post-statistics`, echo(500))
      .onPrefix("https://api.apify.com/v2/acts/", echo(500));
    try {
      const admin = browser(base);
      await admin.login(ADMIN_EMAIL);
      await admin.post("/connect/ai/anthropic", { key: AI_KEY });
      await admin.post("/linkedin/consent", {});
      await admin.post("/connect/apify", { token: APIFY_TOKEN });
      await admin.post("/connect/publora", { key: PUBLORA_KEY });
      await admin.post("/connect/publora/account", { platformId: "linkedin-Ab12Cd34" });

      const text = `${DRAFT_TEXT}. Ayer cerré 3 entrevistas en Acme. Hoy pruebo otra cosa.`;
      const created = await admin.post("/linkedin/drafts", { destination: "quality", text });
      const id = new URL(created.headers.get("location") ?? "", base).searchParams.get("draft") ?? "";
      await admin.post(`/linkedin/drafts/${id}/approve-exception`, {
        text,
        reason: "Lo apruebo así, está bien.",
      });
      // Programar: Publora rechaza repitiendo la llave y el texto.
      const scheduled = await admin.post(`/linkedin/drafts/${id}/schedule`, {
        date: "2026-11-27",
        time: "09:00",
        confirm: "yes",
      });
      assert.equal(scheduled.status, 503);
      // Comentar: la IA revienta con el texto ajeno; Apify revienta al traer el post.
      const url = "https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000555/";
      await admin.post("/linkedin/community/draft", { url, sourceText: `Post de ${THIRD}`, confirm: "yes" });
      await admin.post("/linkedin/community/fetch-post", { url, confirm: "yes" });
      // Métricas y quién interactuó sobre un post publicado.
      const now = w.clock.now().toISOString();
      w.db
        .prepare(
          `INSERT INTO studio_schedules (id, user_id, draft_id, post_group_id, scheduled_at, status, idempotency_key, posted_urn, permalink, published_at, created_at, updated_at)
           SELECT 'sch1', user_id, id, 'pg', ?, 'published', 'k', 'urn:li:share:7300000000000000001', NULL, ?, ?, ? FROM studio_drafts WHERE id = ?`,
        )
        .run(now, now, now, now, id);
      w.db.prepare("UPDATE studio_drafts SET status = 'published' WHERE id = ?").run(id);
      await admin.post(`/linkedin/drafts/${id}/metrics`, {});
      await admin.post(`/linkedin/drafts/${id}/engagers`, { confirm: "yes" });
      await admin.get("/linkedin?phase=metrics");

      assert.ok(
        w.logs.some((l) => l.includes("publora.error")),
        "Publora sí dejó registro, sin los datos",
      );
      const all = w.logs.join("\n");
      for (const secret of [PUBLORA_KEY, AI_KEY, APIFY_TOKEN, DRAFT_TEXT, THIRD, ADMIN_EMAIL])
        assert.ok(!all.includes(secret), `se filtró ${secret.slice(0, 12)}…`);
    } finally {
      server.close();
    }
  });

  it("004: OpenRouter que falla repitiendo la llave, el correo y el CV no deja nada de eso en el registro", async () => {
    const OR_KEY = "sk-or-v1-LLAVESECRETA1234567890";
    // Como en app.ts: el adaptador real de OpenRouter, con su reporte de errores al registro del sitio.
    let real: ReturnType<typeof createOpenRouterProvider> | undefined;
    const openRouter = {
      id: "openrouter" as const,
      validateKey: (k: string) => real?.validateKey(k) ?? Promise.resolve(false),
      rank: (...a: Parameters<RankingProvider["rank"]>) =>
        real?.rank(...a) ?? Promise.resolve({ ok: false as const, error: "unavailable" as const }),
      draftPost: (...a: Parameters<StudioWriter["draftPost"]>) =>
        real?.draftPost(...a) ?? Promise.resolve({ ok: false as const, error: "unavailable" as const }),
      nextQuestion: (...a: Parameters<StudioWriter["nextQuestion"]>) =>
        real?.nextQuestion(...a) ?? Promise.resolve({ ok: false as const, error: "unavailable" as const }),
      draftComments: (...a: Parameters<StudioWriter["draftComments"]>) =>
        real?.draftComments(...a) ?? Promise.resolve({ ok: false as const, error: "unavailable" as const }),
      draftReply: (...a: Parameters<StudioWriter["draftReply"]>) =>
        real?.draftReply(...a) ?? Promise.resolve({ ok: false as const, error: "unavailable" as const }),
      classifyPeople: (...a: Parameters<StudioWriter["classifyPeople"]>) =>
        real?.classifyPeople(...a) ?? Promise.resolve({ ok: false as const, error: "unavailable" as const }),
    };
    const { w, server, base, http } = await start(openRouter);
    real = createOpenRouterProvider({
      http,
      clock: new FakeClock(),
      siteUrl: "https://x",
      report: (detail) => w.logger.warn("ranking.provider_error", { ...detail }),
    });
    const OR = "https://openrouter.ai/api/v1";
    http
      .on(`${OR}/key`, response(200, fixtureText("openrouter/key.json")))
      .on(`${OR}/models/acme/lector-1/endpoints`, response(200, fixtureText("openrouter/endpoints-ok.json")))
      .on(`${OR}/endpoints/zdr`, response(200, fixtureText("openrouter/zdr.json")))
      .on(`${OR}/chat/completions`, () =>
        response(
          401,
          JSON.stringify({
            error: {
              code: 401,
              message: `llave ${OR_KEY} de ${USER_EMAIL}: ${CV_TEXT} ${VOICE_TEXT}`,
              metadata: { error_type: "authentication" },
            },
          }),
        ),
      );
    try {
      const admin = browser(base);
      await admin.login(ADMIN_EMAIL);
      await admin.post("/admin/users", { email: USER_EMAIL, name: "Ana Secreta", role: "user" });
      const ana = browser(base);
      await ana.login(USER_EMAIL);
      assert.equal(
        (await ana.upload("/cv", new TextEncoder().encode(`%PDF-1.4\n${CV_TEXT}\n%%EOF`))).status,
        303,
      );
      const connected = await ana.post("/connect/ai/openrouter", { key: OR_KEY, model: "acme/lector-1" });
      assert.equal(connected.status, 303);
      assert.equal((await ana.post("/cv/consent", { provider: "openrouter" })).status, 303);
      assert.equal((await ana.post("/connect/apify", { token: APIFY_TOKEN })).status, 303);
      await ana.post("/portals/selection", { portalIds: "linkedin" });
      w.app.queue.start();
      await ana.post("/search", { topics: "java", windowDays: "30", modalities: "remote" });
      await w.app.queue.idle();
      // Estudio: voz privada y entrevista con el consentimiento de OpenRouter.
      await ana.post("/linkedin/voice", { whoIAm: VOICE_TEXT, wordsIUse: "Java" });
      await ana.post("/linkedin/consent", {});
      await ana.post("/linkedin/interview", { confirm: "yes" });

      const all = w.logs.join("\n");
      assert.match(all, /ranking\.provider_error/);
      assert.match(all, /"provider":"openrouter"/);
      assert.match(all, /authentication/, "queda el tipo del error");
      for (const secret of [OR_KEY, USER_EMAIL, CV_TEXT, VOICE_TEXT, APIFY_TOKEN])
        assert.ok(!all.includes(secret), `se filtró ${secret.slice(0, 12)}…`);
    } finally {
      server.close();
    }
  });
});

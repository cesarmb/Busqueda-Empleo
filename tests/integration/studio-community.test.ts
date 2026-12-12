// 003, historia 2 (FR-010 a FR-016, FR-013a): Comunidad. La IA propone, la persona elige y aprueba cada texto; solo
// ese se publica. Sin el permiso de publicar, todo sigue en copiar y pegar. Sin confirm=yes nada gasta ni publica.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RankingProvider } from "../../src/domain/ranking-provider.js";
import type { CommentsRequest, ReplyRequest, StudioWriter } from "../../src/domain/studio/writer-port.js";
import { apifyActor, apifyRuns } from "../helpers/apify-actor.js";
import { FakeHttpClient, response } from "../helpers/fakes.js";
import { fixtureJson, fixtureText } from "../helpers/fixture.js";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";

const PUBLORA = "https://api.publora.com/api/v1";
const POST_URL = "https://www.linkedin.com/posts/ana-ejemplo_activity-7300000000000000555-AbCd";
const POST_URN = "urn:li:activity:7300000000000000555";
const SOURCE = "Hoy migramos el último servicio a la nube. Tres lecciones que nadie me contó.";
/** Textos que pasan el humanizador (70 o más y ningún indicador debajo de 55). */
const GOOD =
  "Nos pasó con 12 servicios en 2024. Lo más caro no fue migrar: fue el monitoreo, que tuvimos que rehacer completo para cada equipo durante tres meses. ¿Medían latencias antes?";
const EDITED =
  "Nos pasó con 12 servicios en 2024. Lo caro fue el monitoreo. Tuvimos que rehacerlo completo para cada uno de los cuatro equipos, y eso nos tomó tres meses en lugar de las dos semanas que habíamos calculado. ¿Medían latencias antes?";
const REPLY =
  "Usé k6 con 200 usuarios simulados durante una semana. Lo corría cada noche a las 2. Así vi que el pool de conexiones se agotaba con 150, no con 200. ¿Tú qué herramienta usas?";
const ok = (file: string, status = 200) => response(status, fixtureText(`publora/${file}`));

function http() {
  const h = new FakeHttpClient()
    .on(`${PUBLORA}/platform-connections`, ok("platform-connections.json"))
    .on(`${PUBLORA}/linkedin-comments`, ok("linkedin-comment.json", 201))
    .on("https://api.apify.com/v2/users/me", response(200, JSON.stringify({ data: { id: "u1" } })));
  apifyActor(h, "apimaestro/linkedin-post-detail", fixtureJson("apify-linkedin/post-detail.json"));
  apifyActor(
    h,
    "apimaestro/linkedin-post-comments-replies-engagements-scraper-no-cookies",
    fixtureJson("apify-linkedin/post-comments.json"),
  );
  apifyActor(h, "apimaestro/linkedin-profile-posts", fixtureJson("apify-linkedin/profile-posts.json"));
  return h;
}

async function setup(options: { publora?: boolean; consent?: boolean } = {}) {
  const comments: CommentsRequest[] = [];
  const replies: ReplyRequest[] = [];
  const gemini: RankingProvider & StudioWriter = {
    id: "gemini",
    validateKey: async () => true,
    rank: async () => ({ ok: false, error: "unavailable" }),
    draftPost: async () => ({ ok: false, error: "unavailable" }),
    nextQuestion: async () => ({ ok: false, error: "unavailable" }),
    draftComments: async (_key, request) => {
      comments.push(request);
      return { ok: true, value: { comments: [GOOD, "Buen punto, gracias por compartir."] } };
    },
    draftReply: async (_key, request) => {
      replies.push(request);
      return { ok: true, value: { reply: "Usé k6 con escenarios de 200 usuarios durante una semana." } };
    },
    scoreProfile: async () => ({ ok: false, error: "unavailable" }),
    proposeProfile: async () => ({ ok: false, error: "unavailable" }),
    classifyPeople: async () => ({ ok: false, error: "unavailable" }),
  };
  const h = http();
  const w = fullApp({ http: h, aiProviders: new Map([["gemini", gemini]]) });
  const admin = await w.login(ADMIN_EMAIL);
  await admin.post("/connect/ai/gemini", { key: "AIza-prueba-1234" });
  if (options.consent !== false) await admin.post("/linkedin/consent", {});
  await admin.post("/connect/apify", { token: "apify_api_prueba" });
  if (options.publora !== false) {
    await admin.post("/connect/publora", { key: "sk_publora_prueba" });
    await admin.post("/connect/publora/account", { platformId: "linkedin-Ab12Cd34" });
  }
  // Plan de la semana con dos cuentas (la segunda con su enlace de perfil).
  const plan: Record<string, string> = { week: "2026-11-23" };
  for (let i = 0; i < 7; i += 1) plan[`day${i}_mode`] = "engage";
  Object.assign(plan, {
    acc0_group: "reach",
    acc0_name: "Ana Ejemplo",
    acc0_url: "https://www.linkedin.com/in/ana-ejemplo",
    acc5_group: "peer",
    acc5_name: "Luis",
  });
  await admin.post("/linkedin/plan", plan);
  h.requests.length = 0;
  const publoraCalls = () => h.requests.filter((r) => r.url.startsWith(PUBLORA));
  const interactionOf = (location: unknown) =>
    new URL(String(location), "http://x").searchParams.get("interaction") ?? "";
  return { w, h, admin, comments, replies, publoraCalls, interactionOf };
}

const draftForm = { url: POST_URL, sourceText: SOURCE, account: "0", confirm: "yes" };

describe("Comunidad: comentar un post", () => {
  it("muestra las cuentas del plan con sus interacciones de la semana y la meta (FR-010, FR-016)", async () => {
    const { admin } = await setup();
    const body = String((await admin.get("/linkedin?phase=community&week=2026-11-23")).body);
    assert.ok(body.includes("Ana Ejemplo") && body.includes("Luis"));
    assert.match(body, /0 de 15 interacciones/);
  });

  it("sin confirm=yes nada gasta ni publica (constitución 1.1.0)", async () => {
    const { admin, h, comments } = await setup();
    const { confirm: _c, ...noConfirm } = draftForm;
    assert.equal((await admin.post("/linkedin/community/draft", noConfirm)).status, 422);
    assert.equal((await admin.post("/linkedin/community/fetch-post", { url: POST_URL })).status, 422);
    assert.equal((await admin.post("/linkedin/community/account-posts", { account: "0" })).status, 422);
    assert.equal(comments.length, 0);
    assert.equal(apifyRuns(h).length, 0);
  });

  it("sin el consentimiento vigente responde 409 y no llama a la IA", async () => {
    const { admin, comments } = await setup({ consent: false });
    const res = await admin.post("/linkedin/community/draft", draftForm);
    assert.equal(res.status, 409);
    assert.equal(comments.length, 0);
  });

  it("un enlace que no es de un post no gasta nada", async () => {
    const { admin, comments, h } = await setup();
    const res = await admin.post("/linkedin/community/draft", {
      ...draftForm,
      url: "https://www.linkedin.com/in/ana",
    });
    assert.equal(res.status, 422);
    assert.match(String(res.body), /enlace de un post/);
    assert.equal(comments.length + apifyRuns(h).length, 0);
  });

  it("trae el post con Apify solo al confirmarlo, y deja el texto listo para pedir comentarios", async () => {
    const { admin, h } = await setup();
    const res = await admin.post("/linkedin/community/fetch-post", { url: POST_URL, confirm: "yes" });
    assert.equal(res.status, 200);
    assert.equal(apifyRuns(h).length, 1);
    assert.ok(String(res.body).includes("Tres lecciones"));
  });

  it("trae los posts recientes de una cuenta del plan con enlace", async () => {
    const { admin, h } = await setup();
    const res = await admin.post("/linkedin/community/account-posts", { account: "0", confirm: "yes" });
    assert.equal(res.status, 200);
    assert.ok(String(res.body).includes("Buscamos dos personas para el equipo de pagos."));
    assert.equal(apifyRuns(h).length, 1);
    const none = await admin.post("/linkedin/community/account-posts", { account: "5", confirm: "yes" });
    assert.equal(none.status, 422, "Luis no tiene enlace de perfil");
  });

  it("la IA propone comentarios en el idioma del post, con su nota, y publica solo el elegido y editado", async () => {
    const { admin, comments, publoraCalls, interactionOf } = await setup();
    const res = await admin.post("/linkedin/community/draft", draftForm);
    assert.equal(res.status, 303);
    assert.equal(comments.length, 1);
    assert.equal(comments[0]?.postText, SOURCE);
    assert.equal(comments[0]?.language, "es");
    const id = interactionOf(res.headers.location);
    const page = String((await admin.get(String(res.headers.location))).body);
    assert.ok(page.includes(GOOD) && page.includes("Buen punto"));
    assert.match(page, /se publica en LinkedIn/);
    assert.equal(publoraCalls().length, 0, "proponer no publica nada");

    const edited = EDITED;
    assert.equal(
      (await admin.post(`/linkedin/interactions/${id}/publish`, { text: edited })).status,
      422,
      "sin confirm",
    );
    const published = await admin.post(`/linkedin/interactions/${id}/publish`, {
      text: edited,
      confirm: "yes",
    });
    assert.equal(published.status, 303);
    const [call] = publoraCalls();
    assert.deepEqual(JSON.parse(call?.body ?? "{}"), {
      postedId: POST_URN,
      message: edited,
      platformId: "linkedin-Ab12Cd34",
    });
    assert.match(
      String((await admin.get("/linkedin?phase=community&week=2026-11-23")).body),
      /1 de 15 interacciones/,
    );
  });

  it("un comentario debajo del umbral pide motivo para publicarse", async () => {
    const { admin, publoraCalls, interactionOf } = await setup();
    const res = await admin.post("/linkedin/community/draft", draftForm);
    const id = interactionOf(res.headers.location);
    // Puro relleno: queda debajo del umbral aunque los comentarios ya no pidan un mínimo de frases.
    const short = "Excelente aporte, sin duda alguna la innovación es clave en el mundo actual.";
    const noReason = await admin.post(`/linkedin/interactions/${id}/publish`, {
      text: short,
      confirm: "yes",
    });
    assert.equal(noReason.status, 422);
    assert.match(String(noReason.body), /motivo/i);
    assert.equal(publoraCalls().length, 0);
    const withReason = await admin.post(`/linkedin/interactions/${id}/publish`, {
      text: short,
      reason: "Es corto a propósito.",
      confirm: "yes",
    });
    assert.equal(withReason.status, 303);
    assert.equal(publoraCalls().length, 1);
  });

  it("un comentario de una sola frase limpia se publica sin pedir motivo (cambio del 2026-11-30)", async () => {
    const { admin, publoraCalls, interactionOf } = await setup();
    const res = await admin.post("/linkedin/community/draft", draftForm);
    const id = interactionOf(res.headers.location);
    const short = "¿Cuánto tardaron en mover el primer servicio?";
    const published = await admin.post(`/linkedin/interactions/${id}/publish`, {
      text: short,
      confirm: "yes",
    });
    assert.equal(published.status, 303);
    assert.equal(JSON.parse(publoraCalls()[0]?.body ?? "{}").message, short);
  });

  it("la meta se guarda entre 1 y 100", async () => {
    const { admin } = await setup();
    assert.equal((await admin.post("/linkedin/goal", { goal: "0" })).status, 422);
    assert.equal((await admin.post("/linkedin/goal", { goal: "101" })).status, 422);
    assert.equal((await admin.post("/linkedin/goal", { goal: "20" })).status, 303);
    assert.match(
      String((await admin.get("/linkedin?phase=community&week=2026-11-23")).body),
      /0 de 20 interacciones/,
    );
  });

  it("un token de Apify rechazado queda vencido en Conectar", async () => {
    const { w, h, admin } = await setup();
    h.on(
      "https://api.apify.com/v2/acts/apimaestro~linkedin-post-detail/runs?waitForFinish=15",
      response(401, "{}"),
    );
    const res = await admin.post("/linkedin/community/fetch-post", { url: POST_URL, confirm: "yes" });
    assert.equal(res.status, 409);
    assert.match(String(res.body), /Apify/);
    assert.equal(
      w.db.prepare("SELECT status FROM connections WHERE tool = 'apify'").get()?.status,
      "expired",
    );
  });
});

describe("Comunidad sin el permiso de publicar", () => {
  it("redacta igual y marca la interacción como hecha sin llamar a Publora (FR-013a)", async () => {
    const { w, admin, h } = await setup({ publora: false });
    await admin.post("/admin/users", { email: "ana@b.mx", name: "Ana", role: "user" });
    const ana = await w.login("ana@b.mx");
    await ana.post("/connect/ai/gemini", { key: "AIza-ana-1234" });
    await ana.post("/linkedin/consent", {});
    const res = await ana.post("/linkedin/community/draft", draftForm);
    assert.equal(res.status, 303);
    const id = new URL(String(res.headers.location), "http://x").searchParams.get("interaction") ?? "";
    const page = String((await ana.get(String(res.headers.location))).body);
    assert.ok(!page.includes("Publicar comentario"));
    assert.ok(page.includes("Abrir el post en LinkedIn"));
    assert.equal(
      (await ana.post(`/linkedin/interactions/${id}/publish`, { text: GOOD, confirm: "yes" })).status,
      403,
    );
    assert.equal((await ana.post(`/linkedin/interactions/${id}/done`, { text: GOOD })).status, 303);
    assert.match(String((await ana.get("/linkedin?phase=community")).body), /1 de 15 interacciones/);
    assert.equal(
      h.requests.filter((r) => r.url.startsWith(PUBLORA)).length,
      0,
      "nunca se llama a Publora sin el permiso",
    );
  });
});

describe("Comunidad: responder comentarios de los posts propios", () => {
  /** Un post propio ya publicado con Publora (su URN está en la programación). */
  async function published() {
    const ctx = await setup();
    const { w, admin } = ctx;
    const text = "Hace 30 días dejé de aplicar a ciegas. Armé un portal que compara 215 vacantes con mi CV.";
    const created = await admin.post("/linkedin/drafts", { destination: "quality", text });
    const draftId = new URL(String(created.headers.location), "http://x").searchParams.get("draft") ?? "";
    await admin.post(`/linkedin/drafts/${draftId}/approve-exception`, {
      text,
      reason: "Lo reviso yo, va así.",
    });
    const now = w.clock.now().toISOString();
    w.db
      .prepare(
        `INSERT INTO studio_schedules (id, user_id, draft_id, post_group_id, scheduled_at, status, idempotency_key, posted_urn, permalink, published_at, created_at, updated_at)
         SELECT 'sch1', user_id, id, 'pg_001', ?, 'published', 'k', ?, 'https://www.linkedin.com/feed/update/x/', ?, ?, ? FROM studio_drafts WHERE id = ?`,
      )
      .run(now, POST_URN, now, now, now, draftId);
    w.db.prepare("UPDATE studio_drafts SET status = 'published' WHERE id = ?").run(draftId);
    ctx.h.requests.length = 0;
    return { ...ctx, draftId };
  }

  it("trae los comentarios con Apify al confirmarlo y marca los que ya tienen respuesta", async () => {
    const { admin, h, draftId } = await published();
    assert.equal((await admin.post(`/linkedin/drafts/${draftId}/comments`, {})).status, 422, "sin confirm");
    assert.equal(apifyRuns(h).length, 0);
    const res = await admin.post(`/linkedin/drafts/${draftId}/comments`, { confirm: "yes" });
    assert.equal(res.status, 303);
    const page = String((await admin.get("/linkedin?phase=community&week=2026-11-23")).body);
    assert.ok(page.includes("¿Qué usaste para las pruebas de carga?"));
    assert.match(page, /respondido/i);
  });

  it("propone una respuesta y la publica en el hilo del comentario", async () => {
    const { w, admin, replies, publoraCalls, draftId, interactionOf } = await published();
    await admin.post(`/linkedin/drafts/${draftId}/comments`, { confirm: "yes" });
    const received = w.db
      .prepare("SELECT id FROM studio_received_comments WHERE comment_urn LIKE '%7300000000000000777)'")
      .get();
    const res = await admin.post(`/linkedin/received/${received?.id}/reply`, { confirm: "yes" });
    assert.equal(res.status, 303);
    assert.equal(replies[0]?.commentText, "¿Qué usaste para las pruebas de carga?");
    const id = interactionOf(res.headers.location);
    const text = REPLY;
    assert.equal(
      (await admin.post(`/linkedin/interactions/${id}/publish`, { text, confirm: "yes" })).status,
      303,
    );
    const [call] = publoraCalls();
    assert.deepEqual(JSON.parse(call?.body ?? "{}"), {
      postedId: POST_URN,
      message: text,
      platformId: "linkedin-Ab12Cd34",
      parentComment: `urn:li:comment:(${POST_URN},7300000000000000777)`,
    });
    assert.equal(
      w.db.prepare("SELECT replied FROM studio_received_comments WHERE id = ?").get(String(received?.id))
        ?.replied,
      1,
    );
  });
});

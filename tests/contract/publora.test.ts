// 003, contracts/publishing-and-reading.md y research R1–R5: el adaptador de Publora. Programa siempre con fecha,
// nunca borra un post que ya salió y traduce cada error sin dejar la llave ni el texto en el registro.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createPubloraService, type PubloraReport } from "../../src/adapters/publora.js";
import { FakeHttpClient, response } from "../helpers/fakes.js";
import { fixtureText } from "../helpers/fixture.js";

const API = "https://api.publora.com/api/v1";
const KEY = "sk_publora_secreta_1234";
const TEXT = "TEXTO-DEL-POST-PRIVADO";
const signal = () => new AbortController().signal;
const ok = (file: string, status = 200) => response(status, fixtureText(`publora/${file}`));

function service(http: FakeHttpClient, reports: PubloraReport[] = []) {
  return createPubloraService({ http, report: (r) => reports.push(r) });
}

const scheduleRequest = {
  platformId: "linkedin-Ab12Cd34",
  content: TEXT,
  scheduledAtUtc: "2026-12-01T14:15:00.000Z",
  idempotencyKey: "clave-1",
};

describe("Publora", () => {
  it("lista solo las cuentas de LinkedIn, con la llave en x-publora-key", async () => {
    const http = new FakeHttpClient().on(`${API}/platform-connections`, ok("platform-connections.json"));
    const out = await service(http).accounts(KEY, signal());
    assert.deepEqual(out, {
      ok: true,
      value: [
        { platformId: "linkedin-Ab12Cd34", name: "Cesar Ejemplo", tokenStatus: "valid" },
        { platformId: "linkedin-Zz99Yy88", name: "Otra cuenta", tokenStatus: "expiring_soon" },
      ],
    });
    assert.equal(http.requests[0]?.headers?.["x-publora-key"], KEY);
    assert.ok(!http.requests[0]?.url.includes(KEY), "la llave nunca va en la URL");
  });

  it("programa con scheduledTime y una llave de idempotencia, nunca con publishNow (FR-006)", async () => {
    const http = new FakeHttpClient().on(`${API}/create-post`, ok("create-post.json"));
    const out = await service(http).schedule(KEY, scheduleRequest, signal());
    assert.deepEqual(out, { ok: true, value: { postGroupId: "pg_001" } });
    const req = http.requests[0];
    assert.equal(req?.method, "POST");
    assert.equal(req?.headers?.["idempotency-key"], "clave-1");
    assert.deepEqual(JSON.parse(req?.body ?? "{}"), {
      content: TEXT,
      platforms: ["linkedin-Ab12Cd34"],
      scheduledTime: "2026-12-01T14:15:00.000Z",
    });
  });

  it("si Publora no responde, reintenta la programación con la misma llave de idempotencia", async () => {
    const http = new FakeHttpClient().on(`${API}/create-post`, response(503, "{}"), ok("create-post.json"));
    assert.equal((await service(http).schedule(KEY, scheduleRequest, signal())).ok, true);
    assert.deepEqual(
      http.requests.map((r) => r.headers?.["idempotency-key"]),
      ["clave-1", "clave-1"],
    );
  });

  it("reprograma con PUT /update-post/{id}", async () => {
    const http = new FakeHttpClient().on(`${API}/update-post/pg_001`, ok("update-post.json"));
    const out = await service(http).reschedule(KEY, "pg_001", "2026-12-01T15:00:00.000Z", signal());
    assert.deepEqual(out, { ok: true, value: null });
    assert.equal(http.requests[0]?.method, "PUT");
    assert.deepEqual(JSON.parse(http.requests[0]?.body ?? "{}"), {
      scheduledTime: "2026-12-01T15:00:00.000Z",
    });
  });

  it("lee el estado: programado, publicado con su URN y enlace, o fallido con su motivo", async () => {
    const read = async (file: string) =>
      service(new FakeHttpClient().on(`${API}/get-post/pg_001`, ok(file))).status(KEY, "pg_001", signal());
    assert.deepEqual(await read("get-post-scheduled.json"), {
      ok: true,
      value: { state: "scheduled", postUrn: null, permalink: null, publishedAt: null, reason: null },
    });
    assert.deepEqual(await read("get-post-published.json"), {
      ok: true,
      value: {
        state: "published",
        postUrn: "urn:li:share:7300000000000000001",
        permalink: "https://www.linkedin.com/feed/update/urn:li:share:7300000000000000001/",
        publishedAt: "2026-12-01T14:15:04.000Z",
        reason: null,
      },
    });
    const failed = await read("get-post-failed.json");
    assert.equal(failed.ok ? failed.value.state : "", "failed");
    assert.equal(failed.ok ? failed.value.reason : "", "LinkedIn rejected the post");
  });

  it("cancela solo si sigue programado; uno publicado no se borra (research R4)", async () => {
    const scheduled = new FakeHttpClient()
      .on(`${API}/get-post/pg_001`, ok("get-post-scheduled.json"))
      .on(`${API}/delete-post/pg_001`, ok("delete-post.json"));
    assert.deepEqual(await service(scheduled).cancel(KEY, "pg_001", signal()), {
      ok: true,
      value: "cancelled",
    });
    assert.deepEqual(
      scheduled.requests.map((r) => `${r.method ?? "GET"} ${r.url.replace(API, "")}`),
      ["GET /get-post/pg_001", "DELETE /delete-post/pg_001"],
    );

    const published = new FakeHttpClient().on(`${API}/get-post/pg_001`, ok("get-post-published.json"));
    assert.deepEqual(await service(published).cancel(KEY, "pg_001", signal()), {
      ok: true,
      value: "already_published",
    });
    assert.equal(published.requests.length, 1, "no llama a DELETE");
  });

  it("comenta o responde en el hilo, y rechaza más de 1,250 caracteres sin llamar", async () => {
    const http = new FakeHttpClient().on(`${API}/linkedin-comments`, ok("linkedin-comment.json", 201));
    const out = await service(http).comment(
      KEY,
      {
        platformId: "linkedin-Ab12Cd34",
        postUrn: "urn:li:activity:7300000000000000555",
        message: "Buen punto",
        parentCommentUrn: "urn:li:comment:(urn:li:activity:7300000000000000555,7300000000000000777)",
      },
      signal(),
    );
    assert.deepEqual(out, {
      ok: true,
      value: { commentUrn: "urn:li:comment:(urn:li:activity:7300000000000000555,7300000000000000999)" },
    });
    assert.deepEqual(JSON.parse(http.requests[0]?.body ?? "{}"), {
      postedId: "urn:li:activity:7300000000000000555",
      message: "Buen punto",
      platformId: "linkedin-Ab12Cd34",
      parentComment: "urn:li:comment:(urn:li:activity:7300000000000000555,7300000000000000777)",
    });
    const long = await service(http).comment(
      KEY,
      { platformId: "linkedin-Ab12Cd34", postUrn: "urn:li:activity:1", message: "x".repeat(1251) },
      signal(),
    );
    assert.deepEqual(long, { ok: false, error: "too_long" });
    assert.equal(http.requests.length, 1);
  });

  it("un comentario no se reintenta solo: repetirlo se vería publicado dos veces", async () => {
    const http = new FakeHttpClient().on(`${API}/linkedin-comments`, response(503, "{}"));
    const out = await service(http).comment(
      KEY,
      { platformId: "linkedin-Ab12Cd34", postUrn: "urn:li:activity:1", message: "Hola" },
      signal(),
    );
    assert.deepEqual(out, { ok: false, error: "unavailable" });
    assert.equal(http.requests.length, 1);
  });

  it("traduce los errores de Publora con sus datos", async () => {
    const cases: [ReturnType<typeof response>, unknown][] = [
      [ok("error-401.json", 401), { ok: false, error: "invalid_key" }],
      [ok("error-horizon.json", 403), { ok: false, error: "horizon", maxDate: "2026-12-06T18:00:00.000Z" }],
      [ok("error-scheduled-limit.json", 403), { ok: false, error: "limit_reached", limit: 3, used: 3 }],
      [ok("error-404.json", 404), { ok: false, error: "account_missing" }],
      [ok("error-429.json", 429), { ok: false, error: "rate_limited", retryAfter: 120 }],
      [response(400, '{"error":"POST_NOT_EDITABLE"}'), { ok: false, error: "not_editable" }],
      [response(500, "<html>"), { ok: false, error: "unavailable" }],
    ];
    for (const [res, expected] of cases) {
      const http = new FakeHttpClient().on(`${API}/update-post/pg_001`, res);
      assert.deepEqual(
        await service(http).reschedule(KEY, "pg_001", "2026-12-01T15:00:00.000Z", signal()),
        expected,
        String(res.status),
      );
    }
  });

  it("el registro de un error no lleva la llave ni el texto del post", async () => {
    const reports: PubloraReport[] = [];
    const http = new FakeHttpClient().on(
      `${API}/create-post`,
      response(400, JSON.stringify({ error: `Invalid content: ${TEXT}`, key: KEY })),
    );
    await service(http, reports).schedule(KEY, scheduleRequest, signal());
    assert.equal(reports.length, 1);
    const logged = JSON.stringify(reports);
    assert.ok(!logged.includes(KEY) && !logged.includes(TEXT));
    assert.equal(reports[0]?.status, 400);
  });

  it("lee las estadísticas de un post con queryTypes ALL", async () => {
    const http = new FakeHttpClient().on(
      `${API}/linkedin-post-statistics`,
      ok("linkedin-post-statistics.json"),
    );
    const out = await service(http).statistics(KEY, "linkedin-Ab12Cd34", "urn:li:share:1", signal());
    assert.deepEqual(out, {
      ok: true,
      value: { impressions: 1240, membersReached: 860, reactions: 41, comments: 9, reshares: 3 },
    });
    assert.deepEqual(JSON.parse(http.requests[0]?.body ?? "{}"), {
      postedId: "urn:li:share:1",
      platformId: "linkedin-Ab12Cd34",
      queryTypes: "ALL",
    });
  });

  it("estadísticas: las que LinkedIn no da quedan nulas; un post que ya no existe es not_found", async () => {
    const empty = new FakeHttpClient().on(
      `${API}/linkedin-post-statistics`,
      response(200, '{"success":true,"metrics":null}'),
    );
    assert.deepEqual(await service(empty).statistics(KEY, "linkedin-Ab12Cd34", "urn:li:share:1", signal()), {
      ok: true,
      value: { impressions: null, membersReached: null, reactions: null, comments: null, reshares: null },
    });
    const gone = new FakeHttpClient().on(
      `${API}/linkedin-post-statistics`,
      response(404, '{"error":"Post not found"}'),
    );
    assert.deepEqual(await service(gone).statistics(KEY, "linkedin-Ab12Cd34", "urn:li:share:1", signal()), {
      ok: false,
      error: "not_found",
    });
    const denied = new FakeHttpClient().on(
      `${API}/linkedin-post-statistics`,
      response(403, '{"error":"API access is not enabled for this account"}'),
    );
    // Un 403 aquí es el plan de Publora sin estadísticas, no una llave mala: no debe vencer la conexión.
    assert.deepEqual(await service(denied).statistics(KEY, "linkedin-Ab12Cd34", "urn:li:share:1", signal()), {
      ok: false,
      error: "not_supported",
    });
  });
});

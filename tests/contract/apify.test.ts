import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createApifyClient } from "../../src/adapters/apify.js";
import { FakeClock, FakeHttpClient, fixture, response } from "../helpers/fakes.js";

const API = "https://api.apify.com/v2";
const START = `${API}/acts/curious_coder~linkedin-jobs-scraper/runs?waitForFinish=15`;
const POLL = `${API}/actor-runs/RUN123?waitForFinish=15`;
const items = (offset: number) =>
  `${API}/datasets/DS456/items?clean=true&format=json&offset=${offset}&limit=100`;

function page(n: number, start = 0): string {
  return JSON.stringify(Array.from({ length: n }, (_, i) => ({ id: String(start + i) })));
}

describe("cliente de Apify", () => {
  it("si Apify no deja arrancar la corrida por el límite de memoria o de corridas de la cuenta, espera y reintenta", async () => {
    const limit = JSON.stringify({ error: { type: "actor-memory-limit-exceeded", message: "memoria" } });
    const http = new FakeHttpClient()
      .on(
        START,
        response(402, limit),
        response(429, limit),
        response(201, fixture("apify/run-succeeded.json")),
      )
      .on(items(0), response(200, page(3)));
    const clock = new FakeClock();
    const run = await createApifyClient(http, clock).runActor(
      "t",
      "curious_coder/linkedin-jobs-scraper",
      {},
      { signal: new AbortController().signal, maxItems: 50 },
    );
    assert.equal(run.ok, true);
    assert.equal(http.requests.filter((r) => r.url === START).length, 3);
    assert.deepEqual(clock.sleeps, [5_000, 5_000]);
  });

  it("deja de reintentar el arranque cuando se cancela la búsqueda o se agotan los intentos", async () => {
    const limit = JSON.stringify({ error: { type: "actor-memory-limit-exceeded" } });
    const http = new FakeHttpClient().on(START, response(402, limit));
    const run = await createApifyClient(http, new FakeClock()).runActor(
      "t",
      "curious_coder/linkedin-jobs-scraper",
      {},
      { signal: new AbortController().signal, maxItems: 50 },
    );
    assert.deepEqual(run.ok ? null : run.error, "unavailable");
    assert.ok(http.requests.length <= 30, `intentos acotados: ${http.requests.length}`);
  });

  it("valida el token con una llamada de solo lectura a /users/me", async () => {
    const ok = new FakeHttpClient().on(`${API}/users/me`, response(200, fixture("apify/user-me.json")));
    assert.equal(await createApifyClient(ok, new FakeClock()).validateToken("apify_api_tok"), true);
    assert.equal(ok.requests[0]?.method ?? "GET", "GET");
    assert.equal(ok.requests[0]?.headers?.authorization, "Bearer apify_api_tok");
    const bad = new FakeHttpClient().on(`${API}/users/me`, response(401, fixture("apify/error-401.json")));
    assert.equal(await createApifyClient(bad, new FakeClock()).validateToken("x"), false);
  });

  it("ejecuta el actor, espera a que termine y lee el dataset por páginas hasta el máximo", async () => {
    const http = new FakeHttpClient()
      .on(START, response(201, fixture("apify/run-running.json")))
      .on(
        POLL,
        response(200, fixture("apify/run-running.json")),
        response(200, fixture("apify/run-succeeded.json")),
      )
      .on(items(0), response(200, page(100)))
      .on(items(100), response(200, page(30, 100)));
    const run = await createApifyClient(http, new FakeClock()).runActor(
      "apify_api_tok",
      "curious_coder/linkedin-jobs-scraper",
      { keywords: "java" },
      { signal: new AbortController().signal, maxItems: 500 },
    );
    assert.equal(run.ok, true);
    assert.equal(run.ok ? run.items.length : 0, 130);
    const start = http.requests[0];
    assert.equal(start?.method, "POST");
    assert.deepEqual(JSON.parse(start?.body ?? "{}"), { keywords: "java" });
    assert.equal(start?.headers?.authorization, "Bearer apify_api_tok");
    assert.equal(http.requests.filter((r) => r.url === POLL).length, 2, "espera mientras sigue corriendo");
  });

  it("no lee más páginas que el máximo pedido", async () => {
    const http = new FakeHttpClient()
      .on(START, response(201, fixture("apify/run-succeeded.json")))
      .on(items(0), response(200, page(100)));
    const run = await createApifyClient(http, new FakeClock()).runActor(
      "t",
      "curious_coder/linkedin-jobs-scraper",
      {},
      {
        signal: new AbortController().signal,
        maxItems: 50,
      },
    );
    assert.equal(run.ok ? run.items.length : 0, 50);
    assert.equal(http.requests.filter((r) => r.url.includes("/items")).length, 1);
  });

  it("401 en cualquier paso es 'expired'; un actor fallido es 'failed' con su estado", async () => {
    const expired = new FakeHttpClient().on(START, response(401, fixture("apify/error-401.json")));
    const r1 = await createApifyClient(expired, new FakeClock()).runActor(
      "t",
      "curious_coder/linkedin-jobs-scraper",
      {},
      {
        signal: new AbortController().signal,
        maxItems: 10,
      },
    );
    assert.deepEqual(r1, { ok: false, error: "expired" });

    const failed = new FakeHttpClient().on(START, response(201, fixture("apify/run-failed.json")));
    const r2 = await createApifyClient(failed, new FakeClock()).runActor(
      "t",
      "curious_coder/linkedin-jobs-scraper",
      {},
      {
        signal: new AbortController().signal,
        maxItems: 10,
      },
    );
    assert.equal(r2.ok ? "" : r2.error, "failed");
    assert.match(r2.ok ? "" : (r2.message ?? ""), /FAILED/);
  });

  it("si la búsqueda se cancela, aborta la corrida en Apify para no seguir gastando", async () => {
    const controller = new AbortController();
    const http = new FakeHttpClient()
      .on(START, response(201, fixture("apify/run-running.json")))
      .on(POLL, () => {
        controller.abort();
        return response(200, fixture("apify/run-running.json"));
      })
      .on(`${API}/actor-runs/RUN123/abort`, response(200, fixture("apify/run-failed.json")));
    const run = await createApifyClient(http, new FakeClock()).runActor(
      "t",
      "curious_coder/linkedin-jobs-scraper",
      {},
      {
        signal: controller.signal,
        maxItems: 10,
      },
    );
    assert.equal(run.ok ? "" : run.error, "cancelled");
    assert.ok(http.requests.some((r) => r.url.endsWith("/abort") && r.method === "POST"));
  });

  it("005: con tope por corrida, Apify la detiene sola y se usa lo que alcanzó a traer (TIMED-OUT)", async () => {
    const timedStart = `${START}&timeout=60`;
    const timedOut = JSON.stringify({
      data: { id: "RUN123", status: "TIMED-OUT", defaultDatasetId: "DS456" },
    });
    const http = new FakeHttpClient()
      .on(timedStart, response(201, timedOut))
      .on(items(0), response(200, page(2)));
    const run = await createApifyClient(http, new FakeClock()).runActor(
      "t",
      "curious_coder/linkedin-jobs-scraper",
      {},
      { signal: new AbortController().signal, maxItems: 50, timeoutSecs: 60 },
    );
    assert.deepEqual(run, { ok: true, items: [{ id: "0" }, { id: "1" }] });
    assert.equal(http.requests[0]?.url, timedStart, "el tope va en el arranque");
  });

  it("sin tope, una corrida TIMED-OUT sigue siendo una falla del actor", async () => {
    const timedOut = JSON.stringify({
      data: { id: "RUN123", status: "TIMED-OUT", defaultDatasetId: "DS456" },
    });
    const http = new FakeHttpClient().on(START, response(201, timedOut));
    const run = await createApifyClient(http, new FakeClock()).runActor(
      "t",
      "curious_coder/linkedin-jobs-scraper",
      {},
      { signal: new AbortController().signal, maxItems: 50 },
    );
    assert.equal(run.ok ? "" : run.error, "failed");
  });

  it("el 403 por el límite mensual de la cuenta es 'quota', no un token caducado (prueba real del 2026-12-04)", async () => {
    const blocked = JSON.stringify({
      error: {
        type: "platform-feature-disabled",
        message:
          "You've used the $5.00 of monthly usage included in the Free plan, so Actor runs and other Apify services are blocked until your monthly usage cycle resets.",
      },
    });
    const http = new FakeHttpClient().on(START, response(403, blocked));
    const run = await createApifyClient(http, new FakeClock()).runActor(
      "t",
      "curious_coder/linkedin-jobs-scraper",
      {},
      { signal: new AbortController().signal, maxItems: 50 },
    );
    assert.equal(run.ok ? "" : run.error, "quota");
    assert.equal(http.requests.length, 1, "no reintenta: el bloqueo dura hasta que se reinicie el ciclo");

    const denied = new FakeHttpClient().on(
      START,
      response(403, JSON.stringify({ error: { type: "permission-denied" } })),
    );
    const other = await createApifyClient(denied, new FakeClock()).runActor(
      "t",
      "curious_coder/linkedin-jobs-scraper",
      {},
      { signal: new AbortController().signal, maxItems: 50 },
    );
    assert.equal(other.ok ? "" : other.error, "expired", "otro 403 sigue siendo un token rechazado");
  });
});

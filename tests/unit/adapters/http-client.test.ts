import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createPoliteHttpClient } from "../../../src/adapters/http-client.js";
import { FakeClock, FakeHttpClient, FakeRandom, response } from "../../helpers/fakes.js";

function setup() {
  const clock = new FakeClock();
  const inner = new FakeHttpClient();
  const client = createPoliteHttpClient({
    transport: inner,
    clock,
    random: new FakeRandom(),
    minDelayMs: 500,
    maxDelayMs: 700,
    retryAfter429Ms: 3000,
    max429Retries: 2,
    timeoutMs: 20_000,
  });
  return { clock, inner, client };
}

describe("cliente HTTP con pausas y reintentos", () => {
  it("no pausa en la primera petición a un host y sí entre peticiones al mismo host", async () => {
    const { clock, inner, client } = setup();
    inner.onPrefix("https://a.mx/", response(200, "ok"));
    await client.request({ url: "https://a.mx/1" });
    assert.deepEqual(clock.sleeps, []);
    await client.request({ url: "https://a.mx/2" });
    assert.equal(clock.sleeps.length, 1);
    const pause = clock.sleeps[0] ?? 0;
    assert.ok(pause >= 500 && pause <= 700, `pausa fuera de rango: ${pause}`);
  });

  it("no pausa entre hosts distintos", async () => {
    const { clock, inner, client } = setup();
    inner.onPrefix("https://a.mx/", response(200)).onPrefix("https://b.mx/", response(200));
    await client.request({ url: "https://a.mx/1" });
    await client.request({ url: "https://b.mx/1" });
    assert.deepEqual(clock.sleeps, []);
  });

  it("no vuelve a pausar si ya pasó tiempo suficiente desde la última petición", async () => {
    const { clock, inner, client } = setup();
    inner.onPrefix("https://a.mx/", response(200));
    await client.request({ url: "https://a.mx/1" });
    clock.advance(5_000);
    await client.request({ url: "https://a.mx/2" });
    assert.deepEqual(clock.sleeps, []);
  });

  it("ante 429 espera 3 s y reintenta hasta 2 veces", async () => {
    const { clock, inner, client } = setup();
    inner.on("https://a.mx/x", response(429), response(429), response(200, "por fin"));
    const res = await client.request({ url: "https://a.mx/x" });
    assert.equal(res.status, 200);
    assert.equal(res.body, "por fin");
    assert.equal(inner.requests.length, 3);
    assert.equal(clock.sleeps.filter((s) => s === 3000).length, 2);
  });

  it("devuelve el 429 si sigue después de los reintentos", async () => {
    const { inner, client } = setup();
    inner.on("https://a.mx/x", response(429));
    const res = await client.request({ url: "https://a.mx/x" });
    assert.equal(res.status, 429);
    assert.equal(inner.requests.length, 3);
  });

  it("se cancela con AbortSignal", async () => {
    const { inner, client } = setup();
    inner.onPrefix("https://a.mx/", response(200));
    const controller = new AbortController();
    controller.abort(new Error("cancelada"));
    await assert.rejects(client.request({ url: "https://a.mx/1", signal: controller.signal }), /cancelada/);
  });

  it("pasa a la petición una señal con límite de tiempo", async () => {
    const { inner, client } = setup();
    inner.onPrefix("https://a.mx/", response(200));
    await client.request({ url: "https://a.mx/1" });
    assert.ok(inner.requests[0]?.signal instanceof AbortSignal);
  });

  it("una petición puede pedir su propio límite de tiempo en lugar del general (Michael Page, 004)", async () => {
    // Transporte que tarda 60 ms o se corta antes si la señal se aborta.
    const slow = {
      request: (req: { signal?: AbortSignal }) =>
        new Promise<ReturnType<typeof response>>((resolve, reject) => {
          const timer = setTimeout(() => resolve(response(200, "ok")), 60);
          req.signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(req.signal?.reason);
          });
        }),
    };
    const client = createPoliteHttpClient({
      transport: slow,
      clock: new FakeClock(),
      random: new FakeRandom(),
      minDelayMs: 0,
      maxDelayMs: 0,
      retryAfter429Ms: 0,
      max429Retries: 0,
      timeoutMs: 20,
    });
    await assert.rejects(client.request({ url: "https://a.mx/1" }), { name: "TimeoutError" });
    assert.equal((await client.request({ url: "https://a.mx/2", timeoutMs: 500 })).status, 200);
  });
});

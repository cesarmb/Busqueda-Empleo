import type { Clock, HttpClient, HttpRequest, HttpResponse, RandomSource } from "../domain/ports.js";

export interface PoliteHttpOptions {
  readonly transport: HttpClient;
  readonly clock: Clock;
  readonly random: RandomSource;
  readonly minDelayMs: number;
  readonly maxDelayMs: number;
  readonly retryAfter429Ms: number;
  readonly max429Retries: number;
  readonly timeoutMs: number;
}

/**
 * Cliente "educado" con los portales: pausa aleatoria entre peticiones al mismo host,
 * espera y reintento ante 429, cancelación y límite de tiempo por petición.
 */
export function createPoliteHttpClient(opts: PoliteHttpOptions): HttpClient {
  const lastRequestAt = new Map<string, number>();

  async function pauseFor(host: string, signal?: AbortSignal): Promise<void> {
    const last = lastRequestAt.get(host);
    if (last === undefined) return;
    const wanted = opts.random.int(opts.minDelayMs, opts.maxDelayMs);
    const elapsed = opts.clock.now().getTime() - last;
    if (elapsed < wanted) {
      await opts.clock.sleep(wanted - elapsed, signal);
    }
  }

  async function once(req: HttpRequest, host: string): Promise<HttpResponse> {
    await pauseFor(host, req.signal);
    const timeout = AbortSignal.timeout(req.timeoutMs ?? opts.timeoutMs);
    const signal = req.signal ? AbortSignal.any([req.signal, timeout]) : timeout;
    try {
      return await opts.transport.request({ ...req, signal });
    } finally {
      lastRequestAt.set(host, opts.clock.now().getTime());
    }
  }

  return {
    async request(req) {
      req.signal?.throwIfAborted();
      const host = new URL(req.url).host;
      let res = await once(req, host);
      for (let attempt = 0; res.status === 429 && attempt < opts.max429Retries; attempt += 1) {
        await opts.clock.sleep(opts.retryAfter429Ms, req.signal);
        res = await once(req, host);
      }
      return res;
    },
  };
}

/** Transporte real con `fetch` nativo. */
export const fetchTransport: HttpClient = {
  async request(req) {
    const init: RequestInit = { method: req.method ?? "GET", redirect: "follow" };
    if (req.headers !== undefined) init.headers = req.headers;
    if (req.body !== undefined) init.body = req.body;
    if (req.signal !== undefined) init.signal = req.signal;
    const res = await fetch(req.url, init);
    const headers = new Map<string, string>();
    res.headers.forEach((value, key) => {
      headers.set(key, value);
    });
    return { status: res.status, url: res.url, headers, body: await res.text() };
  },
};

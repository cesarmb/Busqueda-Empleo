import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type {
  Clock,
  HttpClient,
  HttpRequest,
  HttpResponse,
  IdGenerator,
  RandomSource,
} from "../../src/domain/ports.js";

/** Raíz de fixtures en el código fuente (las pruebas compiladas viven en build-test/). */
const FIXTURES_ROOT = fileURLToPath(new URL("../../../tests/fixtures/", import.meta.url));

export function fixture(relativePath: string): string {
  return readFileSync(FIXTURES_ROOT + relativePath, "utf8");
}

/** Reloj virtual: `sleep` avanza el tiempo al instante y registra cada espera. */
export class FakeClock implements Clock {
  readonly sleeps: number[] = [];
  #now: number;

  constructor(isoStart = "2026-11-26T18:00:00.000Z") {
    this.#now = Date.parse(isoStart);
  }

  now(): Date {
    return new Date(this.#now);
  }

  advance(ms: number): void {
    this.#now += ms;
  }

  async sleep(ms: number, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) {
      throw signal.reason ?? new Error("aborted");
    }
    this.sleeps.push(ms);
    this.#now += ms;
  }
}

type Responder = HttpResponse | ((req: HttpRequest) => HttpResponse | Promise<HttpResponse>);

export function response(status: number, body = "", headers: Record<string, string> = {}): HttpResponse {
  return { status, url: "", body, headers: new Map(Object.entries(headers)) };
}

/** Cliente HTTP falso: responde por URL exacta o por prefijo; registra cada petición. */
export class FakeHttpClient implements HttpClient {
  readonly requests: HttpRequest[] = [];
  readonly #exact = new Map<string, Responder[]>();
  readonly #prefix: Array<[string, Responder]> = [];

  /** Encola respuestas para una URL exacta; la última se repite. */
  on(url: string, ...responders: Responder[]): this {
    this.#exact.set(url, responders);
    return this;
  }

  onPrefix(prefix: string, responder: Responder): this {
    this.#prefix.push([prefix, responder]);
    return this;
  }

  async request(req: HttpRequest): Promise<HttpResponse> {
    this.requests.push(req);
    if (req.signal?.aborted) {
      throw req.signal.reason ?? new Error("aborted");
    }
    const queue = this.#exact.get(req.url);
    let responder: Responder | undefined;
    if (queue !== undefined && queue.length > 0) {
      responder = queue.length > 1 ? queue.shift() : queue[0];
    } else {
      responder = this.#prefix.find(([p]) => req.url.startsWith(p))?.[1];
    }
    if (responder === undefined) {
      return { ...response(404, "not found"), url: req.url };
    }
    const res = typeof responder === "function" ? await responder(req) : responder;
    return { ...res, url: res.url === "" ? req.url : res.url };
  }
}

export class SequentialIdGenerator implements IdGenerator {
  #n = 0;
  constructor(private readonly prefix = "id") {}
  next(): string {
    this.#n += 1;
    return `${this.prefix}-${this.#n}`;
  }
}

/** Azar determinista: bytes con un patrón fijo y enteros cíclicos dentro del rango. */
export class FakeRandom implements RandomSource {
  #counter = 0;
  bytes(length: number): Uint8Array {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i += 1) {
      this.#counter = (this.#counter + 1) % 256;
      out[i] = this.#counter;
    }
    return out;
  }
  int(min: number, max: number): number {
    this.#counter += 1;
    return min + (this.#counter % (max - min + 1));
  }
}

/** Reloj cuyo `sleep` solo termina cuando la prueba avanza el tiempo (para límites de tiempo reales). */
export class ManualClock implements Clock {
  #now: number;
  #timers: { at: number; resolve: () => void }[] = [];

  constructor(isoStart = "2026-11-27T18:00:00.000Z") {
    this.#now = Date.parse(isoStart);
  }

  now(): Date {
    return new Date(this.#now);
  }

  sleep(ms: number, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.reject(signal.reason ?? new Error("aborted"));
    return new Promise((resolve, reject) => {
      const timer = { at: this.#now + ms, resolve };
      this.#timers.push(timer);
      signal?.addEventListener("abort", () => {
        this.#timers = this.#timers.filter((t) => t !== timer);
        reject(signal.reason ?? new Error("aborted"));
      });
    });
  }

  /** Avanza el tiempo y despierta los `sleep` vencidos; deja correr las promesas pendientes. */
  async advance(ms: number): Promise<void> {
    this.#now += ms;
    const due = this.#timers.filter((t) => t.at <= this.#now);
    this.#timers = this.#timers.filter((t) => t.at > this.#now);
    for (const t of due) t.resolve();
    await flush();
  }
}

/** Deja que terminen las promesas y callbacks pendientes. */
export async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await new Promise((r) => setImmediate(r));
}

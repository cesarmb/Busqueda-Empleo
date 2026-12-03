// Puertos que el dominio y los adaptadores reciben inyectados (constitución, principio I):
// reloj, red, identificadores y azar nunca se usan directamente.

export interface Clock {
  now(): Date;
  /** Espera `ms` milisegundos; se cancela si `signal` se aborta. */
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

export interface HttpRequest {
  readonly url: string;
  readonly method?: "GET" | "POST" | "PUT" | "DELETE";
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly signal?: AbortSignal;
  /** Límite de tiempo de esta petición; si falta, el cliente usa el suyo (004: Michael Page es lento). */
  readonly timeoutMs?: number;
}

export interface HttpResponse {
  readonly status: number;
  readonly url: string;
  readonly headers: ReadonlyMap<string, string>;
  readonly body: string;
}

export interface HttpClient {
  request(req: HttpRequest): Promise<HttpResponse>;
}

export interface IdGenerator {
  next(): string;
}

export interface RandomSource {
  bytes(length: number): Uint8Array;
  /** Entero uniforme en [min, max]. */
  int(min: number, max: number): number;
}

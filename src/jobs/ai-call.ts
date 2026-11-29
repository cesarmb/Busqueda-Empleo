// Límites de toda llamada a un proveedor de IA (ranking y estudio): tiempo máximo por llamada y reintentos cuando el
// proveedor no responde o está saturado. Los errores que esperar no arregla (llave, saldo, modelo, rechazo) no se
// reintentan, así que no se gasta saldo de más.
import type { Clock } from "../domain/ports.js";
import type { RankingError } from "../domain/ranking-provider.js";

/** Esperas antes de reintentar cuando el proveedor no responde o está saturado (503, red): visto con Gemini. */
export const BUSY_RETRY_DELAYS_MS: readonly number[] = [5_000, 15_000];

/**
 * Tiempo máximo de una llamada. Sin él, una petición que el proveedor deja abierta espera minutos. Gemini tarda más
 * de 2 minutos en un lote de 50 (visto en Fly.io) y Node no espera más de 5 minutos a que empiece la respuesta.
 */
export const CALL_TIMEOUT_MS = 280_000;

export type Outcome = { readonly ok: true } | { readonly ok: false; readonly error: RankingError };

export interface CallLimits {
  readonly clock: Clock;
  readonly signal: AbortSignal;
  /** Solo para pruebas. */
  readonly timeoutMs?: number;
}

/** Una llamada con tiempo máximo. La carrera corta la espera aunque el proveedor no respete la señal. */
export async function callOnce<T extends Outcome>(
  run: (signal: AbortSignal) => Promise<T>,
  limits: CallLimits,
): Promise<T | { readonly ok: false; readonly error: "unavailable" }> {
  const call = new AbortController();
  const cancel = () => call.abort();
  limits.signal.addEventListener("abort", cancel, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<{ readonly ok: false; readonly error: "unavailable" }>((resolve) => {
    timer = setTimeout(() => {
      call.abort();
      resolve({ ok: false, error: "unavailable" });
    }, limits.timeoutMs ?? CALL_TIMEOUT_MS);
  });
  try {
    return await Promise.race([run(call.signal), timedOut]);
  } catch {
    return { ok: false, error: "unavailable" };
  } finally {
    clearTimeout(timer);
    limits.signal.removeEventListener("abort", cancel);
  }
}

/** La llamada con tiempo máximo y, si no hubo respuesta, dos reintentos tras 5 s y 15 s. */
export async function callWithRetries<T extends Outcome>(
  run: (signal: AbortSignal) => Promise<T>,
  limits: CallLimits,
): Promise<T | { readonly ok: false; readonly error: "unavailable" }> {
  let outcome = await callOnce(run, limits);
  for (const delay of BUSY_RETRY_DELAYS_MS) {
    if (outcome.ok || outcome.error !== "unavailable" || limits.signal.aborted) break;
    try {
      await limits.clock.sleep(delay, limits.signal);
    } catch {
      break;
    }
    outcome = await callOnce(run, limits);
  }
  return outcome;
}

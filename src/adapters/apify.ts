// Cliente mínimo de la API de Apify v2 con el token de cada usuario (contracts/external-services.md):
// valida el token, ejecuta un actor, espera a que termine y lee su dataset por páginas.
import type { Clock, HttpClient, HttpResponse } from "../domain/ports.js";

const API = "https://api.apify.com/v2";
/** Segundos que Apify mantiene abierta cada petición esperando el fin de la corrida (menos que el límite HTTP). */
const WAIT_SECS = 15;
const PAGE = 100;
const RUNNING = new Set(["READY", "RUNNING"]);
/**
 * Apify no deja arrancar una corrida cuando la cuenta llegó a su límite de memoria o de corridas a la vez (402 o
 * 429); las otras corridas de la búsqueda terminan en segundos, así que se espera y se reintenta. 20 intentos de
 * 5 s caben en el límite de 150 s por portal, que de todos modos cancela antes.
 */
const START_RETRY_MS = 5_000;
const MAX_START_ATTEMPTS = 20;

export type ApifyRun =
  | { readonly ok: true; readonly items: Record<string, unknown>[] }
  | {
      readonly ok: false;
      /** quota: la cuenta llegó a su límite del mes (403 platform-feature-disabled); el token sigue sirviendo. */
      readonly error: "expired" | "quota" | "failed" | "unavailable" | "cancelled";
      readonly message?: string;
    };

export interface ApifyClient {
  validateToken(token: string): Promise<boolean>;
  runActor(
    token: string,
    actor: string,
    input: Record<string, unknown>,
    opts: {
      readonly signal: AbortSignal;
      readonly maxItems: number;
      /**
       * 005: tope de la corrida en segundos. Apify la detiene sola al cumplirse (TIMED-OUT) y se usa lo que alcanzó a
       * traer, para que una corrida colgada no se lleve las vacantes de las demás.
       */
      readonly timeoutSecs?: number;
    },
  ): Promise<ApifyRun>;
}

function body(res: HttpResponse): unknown {
  try {
    return JSON.parse(res.body);
  } catch {
    return null;
  }
}

function runInfo(res: HttpResponse): { id: string; status: string; datasetId: string } | null {
  const data = (body(res) as { data?: Record<string, unknown> } | null)?.data;
  if (data === undefined || typeof data.id !== "string" || typeof data.status !== "string") return null;
  return { id: data.id, status: data.status, datasetId: String(data.defaultDatasetId ?? "") };
}

/**
 * 403 porque la cuenta usó su saldo del mes (visto el 2026-12-04 en el plan gratuito): Apify bloquea las corridas
 * hasta que se reinicia el ciclo. No es un token rechazado: no hay que pedir reconectar.
 */
function isMonthlyLimit(res: HttpResponse): boolean {
  const error = (body(res) as { error?: { type?: unknown; message?: unknown } } | null)?.error;
  return error?.type === "platform-feature-disabled" || /monthly usage/i.test(String(error?.message ?? ""));
}

export function createApifyClient(http: HttpClient, clock: Clock): ApifyClient {
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });

  async function call(req: Parameters<HttpClient["request"]>[0]): Promise<HttpResponse | "offline"> {
    try {
      return await http.request(req);
    } catch {
      return "offline";
    }
  }

  function failure(res: HttpResponse | "offline"): ApifyRun {
    if (res !== "offline" && res.status === 403 && isMonthlyLimit(res)) return { ok: false, error: "quota" };
    if (res !== "offline" && (res.status === 401 || res.status === 403))
      return { ok: false, error: "expired" };
    return { ok: false, error: "unavailable" };
  }

  return {
    async validateToken(token) {
      const res = await call({ url: `${API}/users/me`, headers: auth(token) });
      return res !== "offline" && res.status === 200;
    },

    async runActor(token, actor, input, opts) {
      const start = () =>
        call({
          url: `${API}/acts/${actor.replace("/", "~")}/runs?waitForFinish=${WAIT_SECS}${opts.timeoutSecs === undefined ? "" : `&timeout=${opts.timeoutSecs}`}`,
          method: "POST",
          headers: { ...auth(token), "content-type": "application/json" },
          body: JSON.stringify(input),
          signal: opts.signal,
        });
      let started = await start();
      for (
        let attempt = 1;
        started !== "offline" &&
        (started.status === 402 || started.status === 429) &&
        attempt < MAX_START_ATTEMPTS;
        attempt += 1
      ) {
        if (opts.signal.aborted) return { ok: false, error: "cancelled" };
        await clock.sleep(START_RETRY_MS, opts.signal).catch(() => {});
        if (opts.signal.aborted) return { ok: false, error: "cancelled" };
        started = await start();
      }
      if (started === "offline" || started.status >= 300) return failure(started);
      let run = runInfo(started);
      if (run === null) return { ok: false, error: "unavailable" };

      while (RUNNING.has(run.status)) {
        if (opts.signal.aborted) {
          await call({ url: `${API}/actor-runs/${run.id}/abort`, method: "POST", headers: auth(token) });
          return { ok: false, error: "cancelled" };
        }
        const polled = await call({
          url: `${API}/actor-runs/${run.id}?waitForFinish=${WAIT_SECS}`,
          headers: auth(token),
          signal: opts.signal,
        });
        if (opts.signal.aborted) continue;
        if (polled === "offline" || polled.status >= 300) return failure(polled);
        run = runInfo(polled) ?? run;
      }
      const timedOutWithLimit = run.status === "TIMED-OUT" && opts.timeoutSecs !== undefined;
      if (run.status !== "SUCCEEDED" && !timedOutWithLimit) {
        return { ok: false, error: "failed", message: `El actor de Apify terminó con estado ${run.status}` };
      }

      const items: Record<string, unknown>[] = [];
      for (let offset = 0; items.length < opts.maxItems; offset += PAGE) {
        const res = await call({
          url: `${API}/datasets/${run.datasetId}/items?clean=true&format=json&offset=${offset}&limit=${PAGE}`,
          headers: auth(token),
          signal: opts.signal,
        });
        if (res === "offline" || res.status >= 300) return failure(res);
        const page = body(res);
        if (!Array.isArray(page)) return { ok: false, error: "unavailable" };
        items.push(...(page as Record<string, unknown>[]));
        if (page.length < PAGE) break;
      }
      return { ok: true, items: items.slice(0, opts.maxItems) };
    },
  };
}

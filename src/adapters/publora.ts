// Publora por su API pública (003, research R1–R5, contracts/publishing-and-reading.md), con la llave de cada persona
// en `x-publora-key`. Siempre programa con fecha; cancela solo lo que no ha salido; no reintenta lo que se vería dos
// veces. El registro de errores lleva el estado y el código, nunca la llave ni el texto.
import type { HttpClient, HttpResponse } from "../domain/ports.js";
import {
  MAX_COMMENT,
  type PublishingError,
  type PublishingOutcome,
  type PublishingService,
} from "../domain/studio/publishing-port.js";
import {
  parseCommentUrn,
  parseConnections,
  parseError,
  parseMetrics,
  parsePostGroupId,
  parsePostStatus,
} from "../validation/studio-publora.js";

export const PUBLORA_API = "https://api.publora.com/api/v1";

export interface PubloraReport {
  readonly service: "publora";
  readonly operation: string;
  readonly status?: number;
  /** Solo códigos de Publora en mayúsculas; los mensajes libres pueden repetir lo enviado. */
  readonly code?: string;
}

/** Reintentos de la programación si Publora no responde, con la misma llave de idempotencia (research R5). */
const SCHEDULE_ATTEMPTS = 3;

type Failure = { readonly ok: false } & PublishingError;

function mapError(res: HttpResponse): Failure {
  const e = parseError(res.body);
  const code = e.code.toUpperCase();
  if (res.status === 401) return { ok: false, error: "invalid_key" };
  if (res.status === 403) {
    if (code === "SCHEDULE_HORIZON_REACHED")
      return { ok: false, error: "horizon", ...(e.maxDate === undefined ? {} : { maxDate: e.maxDate }) };
    if (code === "POST_LIMIT_REACHED" || code === "SCHEDULED_POST_LIMIT_REACHED")
      return {
        ok: false,
        error: "limit_reached",
        ...(e.limit === undefined ? {} : { limit: e.limit }),
        ...(e.used === undefined ? {} : { used: e.used }),
      };
    return { ok: false, error: "invalid_key" };
  }
  if (res.status === 404)
    return code.includes("CONNECTION")
      ? { ok: false, error: "account_missing" }
      : { ok: false, error: "not_found" };
  if (res.status === 429)
    return {
      ok: false,
      error: "rate_limited",
      ...(e.retryAfter === undefined ? {} : { retryAfter: e.retryAfter }),
    };
  if (res.status === 409 || (res.status === 400 && code.includes("NOT_EDITABLE")))
    return { ok: false, error: "not_editable" };
  return { ok: false, error: "unavailable" };
}

export function createPubloraService(deps: {
  readonly http: HttpClient;
  readonly report?: (detail: PubloraReport) => void;
}): PublishingService {
  const report = deps.report ?? (() => {});
  /** Fallas de red o 5xx: las únicas que vale la pena reintentar. */
  const transient = new WeakSet<object>();
  /** Fallas que vinieron de un 401: la llave sí es mala. */
  const unauthorized = new WeakSet<object>();
  const isUnauthorized = (failure: object) => unauthorized.has(failure);
  const passing = (failure: Failure): Failure => {
    transient.add(failure);
    return failure;
  };

  /** Una llamada: la respuesta si es 2xx, o el error ya traducido (y registrado). */
  async function call(
    operation: string,
    apiKey: string,
    request: {
      readonly path: string;
      readonly method?: "GET" | "POST" | "PUT" | "DELETE";
      readonly body?: unknown;
      readonly headers?: Record<string, string>;
    },
    signal: AbortSignal,
  ): Promise<{ readonly ok: true; readonly res: HttpResponse } | Failure> {
    let res: HttpResponse;
    try {
      res = await deps.http.request({
        url: `${PUBLORA_API}${request.path}`,
        method: request.method ?? "GET",
        headers: {
          "x-publora-key": apiKey,
          ...(request.body === undefined ? {} : { "content-type": "application/json" }),
          ...request.headers,
        },
        ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
        signal,
      });
    } catch {
      report({ service: "publora", operation });
      return passing({ ok: false, error: "unavailable" });
    }
    if (res.status >= 200 && res.status < 300) return { ok: true, res };
    const code = parseError(res.body).code;
    report({
      service: "publora",
      operation,
      status: res.status,
      ...(/^[A-Z][A-Z_]{2,60}$/.test(code) ? { code } : {}),
    });
    const failure = res.status >= 500 ? passing(mapError(res)) : mapError(res);
    if (res.status === 401) unauthorized.add(failure);
    return failure;
  }

  const invalid = (operation: string): Failure => {
    report({ service: "publora", operation, code: "INVALID_RESPONSE" });
    return { ok: false, error: "unavailable" };
  };

  const service: PublishingService = {
    async accounts(apiKey, signal) {
      const out = await call("accounts", apiKey, { path: "/platform-connections" }, signal);
      return out.ok ? { ok: true, value: parseConnections(out.res.body) } : out;
    },

    async schedule(apiKey, request, signal) {
      let out: Awaited<ReturnType<typeof call>> = { ok: false, error: "unavailable" };
      for (let attempt = 0; attempt < SCHEDULE_ATTEMPTS; attempt += 1) {
        out = await call(
          "schedule",
          apiKey,
          {
            path: "/create-post",
            method: "POST",
            headers: { "idempotency-key": request.idempotencyKey },
            // Nunca `publishNow`: siempre con fecha (FR-006).
            body: {
              content: request.content,
              platforms: [request.platformId],
              scheduledTime: request.scheduledAtUtc,
            },
          },
          signal,
        );
        if (out.ok || !transient.has(out) || signal.aborted) break;
      }
      if (!out.ok) return out;
      const postGroupId = parsePostGroupId(out.res.body);
      return postGroupId === null ? invalid("schedule") : { ok: true, value: { postGroupId } };
    },

    async reschedule(apiKey, postGroupId, scheduledAtUtc, signal) {
      const out = await call(
        "reschedule",
        apiKey,
        {
          path: `/update-post/${encodeURIComponent(postGroupId)}`,
          method: "PUT",
          body: { scheduledTime: scheduledAtUtc },
        },
        signal,
      );
      return out.ok ? { ok: true, value: null } : out;
    },

    async status(apiKey, postGroupId, signal) {
      const out = await call(
        "status",
        apiKey,
        { path: `/get-post/${encodeURIComponent(postGroupId)}` },
        signal,
      );
      if (!out.ok) return out;
      const status = parsePostStatus(out.res.body);
      return status === null ? invalid("status") : { ok: true, value: status };
    },

    async cancel(apiKey, postGroupId, signal) {
      // Publora borra sin revisar el estado: se lee antes para no perder el registro de un post que ya salió (R4).
      const current = await service.status(apiKey, postGroupId, signal);
      if (!current.ok) return current;
      if (current.value.state === "published") return { ok: true, value: "already_published" };
      if (current.value.state === "failed") return { ok: false, error: "not_editable" };
      const out = await call(
        "cancel",
        apiKey,
        { path: `/delete-post/${encodeURIComponent(postGroupId)}`, method: "DELETE" },
        signal,
      );
      return out.ok ? { ok: true, value: "cancelled" } : out;
    },

    async comment(apiKey, request, signal) {
      if (request.message.length > MAX_COMMENT) return { ok: false, error: "too_long" };
      // Sin reintentos: un comentario repetido se vería publicado dos veces.
      const out = await call(
        "comment",
        apiKey,
        {
          path: "/linkedin-comments",
          method: "POST",
          body: {
            postedId: request.postUrn,
            message: request.message,
            platformId: request.platformId,
            ...(request.parentCommentUrn === undefined ? {} : { parentComment: request.parentCommentUrn }),
          },
        },
        signal,
      );
      if (!out.ok) return out;
      const commentUrn = parseCommentUrn(out.res.body);
      return commentUrn === null ? invalid("comment") : { ok: true, value: { commentUrn } };
    },

    async statistics(apiKey, platformId, postUrn, signal) {
      const out = await call(
        "statistics",
        apiKey,
        {
          path: "/linkedin-post-statistics",
          method: "POST",
          body: { postedId: postUrn, platformId, queryTypes: "ALL" },
        },
        signal,
      );
      if (out.ok) return { ok: true, value: parseMetrics(out.res.body) };
      // Aquí un 403 genérico es el plan sin estadísticas, no una llave mala: la conexión no debe vencer.
      return out.error === "invalid_key" && !isUnauthorized(out)
        ? { ok: false, error: "not_supported" }
        : out;
    },
  };
  return service;
}

/** Para los tipos de las rutas: un resultado sin éxito de cualquier operación. */
export type PubloraFailure = Exclude<PublishingOutcome<unknown>, { ok: true }>;

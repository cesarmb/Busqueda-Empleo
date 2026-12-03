import { parse } from "node-html-parser";
import type { HttpResponse } from "../../domain/ports.js";
import { normalizeText } from "../../domain/text.js";
import type { PortalContext, PortalError, PortalOutcome, RawVacancy } from "./types.js";

/** Identificación honesta del cliente; no se finge ser un navegador. */
export const USER_AGENT = "Mozilla/5.0 (compatible; JobSearchPortal/0.1; busqueda privada de empleo)";

const BLOCK_MARKERS =
  /just a moment\.\.\.|challenge-running|cf-chl|cf_chl|captcha|solo personas reales|access denied|attention required/i;

/** Clasifica una respuesta que no debe procesarse; null si es una página normal. */
export function classifyHttpFailure(res: HttpResponse): PortalError | null {
  if (res.status === 403 || BLOCK_MARKERS.test(res.body.slice(0, 20_000))) return { kind: "blocked" };
  if (res.status === 429) return { kind: "rate_limited" };
  if (res.status >= 400) return { kind: "unknown", message: `El portal respondió HTTP ${res.status}` };
  return null;
}

export function slugify(text: string): string {
  return normalizeText(text)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function htmlToText(html: string): string {
  return parse(html.replace(/<[^>]+>/g, " "))
    .text.replace(/\s+/g, " ")
    .trim();
}

const SYNONYMS: Readonly<Record<string, RegExp>> = {
  java: /\bjava\b|\bspring\b|microservici/,
  ia: /\b(ia|ai)\b|inteligencia artificial|machine learning|\bllms?\b|genai|generativ|agentic|deep learning/,
};

/** ¿El texto trata del tema? Java e IA usan sinónimos; los demás, palabra completa. */
export function topicMatches(topic: string, text: string): boolean {
  const t = normalizeText(topic);
  const haystack = normalizeText(text);
  const synonym = SYNONYMS[t] ?? (t === "ai" || t === "inteligencia artificial" ? SYNONYMS.ia : undefined);
  if (synonym !== undefined) return synonym.test(haystack);
  const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(haystack);
}

export type PageResult =
  | { readonly ok: true; readonly html: string }
  | { readonly ok: false; readonly error: PortalError };

/** Para un portal lento: más tiempo por página y reintentos cuando se agota (004). */
export interface PageOptions {
  readonly timeoutMs?: number;
  readonly timeoutRetries?: number;
}

export async function getHtml(
  ctx: PortalContext,
  url: string,
  options: PageOptions = {},
): Promise<PageResult> {
  if (ctx.signal.aborted) return { ok: false, error: { kind: "unknown", message: "Búsqueda cancelada" } };
  let res: HttpResponse;
  try {
    res = await ctx.http.request({
      url,
      signal: ctx.signal,
      headers: { "user-agent": USER_AGENT, "accept-language": "es-MX,es;q=0.9", accept: "text/html" },
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    });
  } catch (err) {
    if (ctx.signal.aborted) return { ok: false, error: { kind: "unknown", message: "Búsqueda cancelada" } };
    if (err instanceof Error && err.name === "TimeoutError") {
      const retries = options.timeoutRetries ?? 0;
      if (retries > 0) return getHtml(ctx, url, { ...options, timeoutRetries: retries - 1 });
      return { ok: false, error: { kind: "timeout" } };
    }
    return { ok: false, error: { kind: "unknown", message: "No se pudo conectar con el portal" } };
  }
  const failure = classifyHttpFailure(res);
  return failure === null ? { ok: true, html: res.body } : { ok: false, error: failure };
}

export function failed(error: PortalError, partial: readonly RawVacancy[]): PortalOutcome {
  return { ok: false, error, partial };
}

/** Busca el primer JobPosting en los JSON-LD de una página (directo o dentro de @graph). */
export function findJobPosting(html: string): Record<string, unknown> | null {
  for (const script of parse(html).querySelectorAll('script[type="application/ld+json"]')) {
    let data: unknown;
    try {
      data = JSON.parse(script.rawText.replace(/[\n\r\t]/g, " "));
    } catch {
      continue;
    }
    const candidates: unknown[] = Array.isArray(data) ? data : [data];
    for (const c of candidates) {
      if (typeof c !== "object" || c === null) continue;
      const obj = c as Record<string, unknown>;
      if (obj["@type"] === "JobPosting") return obj;
      const graph = obj["@graph"];
      if (Array.isArray(graph)) {
        const job = graph.find(
          (g): g is Record<string, unknown> =>
            typeof g === "object" && g !== null && (g as Record<string, unknown>)["@type"] === "JobPosting",
        );
        if (job !== undefined) return job;
      }
    }
  }
  return null;
}

export function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

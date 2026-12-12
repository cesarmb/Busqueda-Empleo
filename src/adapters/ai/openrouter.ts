// Proveedor OpenRouter (004, contracts/openrouter-adapter.md) con `fetch`. Cada persona elige su modelo; el portal
// exige servidores que no guardan ni entrenan con los datos (ZDR sin retención de seguridad), salida JSON estricta y
// que el propio modelo lea el PDF. Validar la llave y el modelo solo usa lecturas sin costo (research R5); antes de
// cada petición que gasta se arma la lista exacta de servidores permitidos y, si no se puede, no se envía nada (R3).
import type { Clock, HttpClient, HttpResponse } from "../../domain/ports.js";
import type {
  AiCredential,
  ModelCatalog,
  ModelCheck,
  ProviderErrorDetail,
  RankingError,
  RankingProvider,
} from "../../domain/ranking-provider.js";
import {
  buildClassifyInstructions,
  buildCommentsInstructions,
  buildDraftInstructions,
  buildInterviewInstructions,
  buildProfileProposalInstructions,
  buildProfileScoreInstructions,
  buildReplyInstructions,
  CLASSIFY_SCHEMA,
  COMMENTS_SCHEMA,
  INTERVIEW_SCHEMA,
  POST_DRAFT_SCHEMA,
  PROFILE_PROPOSAL_SCHEMA,
  PROFILE_SCORE_SCHEMA,
  REPLY_SCHEMA,
  type StudioWriter,
} from "../../domain/studio/writer-port.js";
import { modelSlug, validateOpenRouterModel } from "../../validation/openrouter.js";
import {
  asArray,
  asRecord,
  base64,
  classifyOutcome,
  commentsOutcome,
  draftOutcome,
  interviewOutcome,
  networkErrorDetail,
  PORTABLE_RANKING_SCHEMA,
  parseJson,
  profileProposalOutcome,
  profileScoreOutcome,
  replyOutcome,
  type TextOutcome,
  toOutcome,
} from "./common.js";

const BASE = "https://openrouter.ai/api/v1";

/** Las listas de servidores cambian poco: se guardan en memoria una hora (research R3). */
export const ZDR_CACHE_MS = 60 * 60 * 1000;

/** Servidor de un modelo: el par (`model_id`, `tag`) lo identifica en la lista ZDR y en `provider.only`. */
interface Endpoint {
  readonly modelId: string;
  readonly tag: string;
}

type Lookup<T, E extends string> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

interface ModelInfo {
  readonly fileInput: boolean;
  /** Servidores que soportan la salida JSON estricta. */
  readonly strict: readonly Endpoint[];
}

const STRICT_PARAMS = ["response_format", "structured_outputs"];

function readEndpoint(entry: Record<string, unknown>): Endpoint | undefined {
  return typeof entry.model_id === "string" && typeof entry.tag === "string"
    ? { modelId: entry.model_id, tag: entry.tag }
    : undefined;
}

function endpoints(entries: readonly Record<string, unknown>[]): Endpoint[] {
  return entries.map(readEndpoint).filter((e): e is Endpoint => e !== undefined);
}

/**
 * Error de OpenRouter → error del portal (research R7). Sirve para las respuestas HTTP de error y para el `error` que
 * llega dentro de un 200; `status` es el estado HTTP o el `code` del error interno.
 */
function mapError(status: number, error: Record<string, unknown>): RankingError {
  const meta = asRecord(error.metadata);
  const type = typeof meta.error_type === "string" ? meta.error_type : "";
  const message = typeof error.message === "string" ? error.message : "";
  if (type === "content_policy_violation" || type === "refusal") return "refused";
  if (status === 401) return "invalid_key";
  if (status === 402) return "no_credit";
  if (status === 403) return typeof meta.limit_source === "string" ? "no_credit" : "refused";
  if (status === 400 || status === 404) return "model_unavailable";
  if (status === 503 && /no endpoints|requirements|parameters/i.test(message)) return "model_unavailable";
  if (status === 408 || status === 429 || status >= 500) return "unavailable";
  return "invalid_output";
}

/**
 * Detalle de un error para el registro (FR-019): estado y tipo, sin el mensaje de OpenRouter, que puede repetir lo
 * que se le envió (el CV, un borrador o el texto de otra persona).
 */
function safeDetail(status: number, error: Record<string, unknown>): ProviderErrorDetail {
  const meta = asRecord(error.metadata);
  const code = typeof error.code === "number" ? error.code : status;
  const type = typeof meta.error_type === "string" ? meta.error_type : String(code);
  return { provider: "openrouter", status, type, message: `OpenRouter respondió con error ${code}` };
}

export function createOpenRouterProvider(deps: {
  readonly http: HttpClient;
  readonly clock: Clock;
  /** Va en `HTTP-Referer`, como pide OpenRouter para identificar la app. */
  readonly siteUrl: string;
  readonly report?: (detail: ProviderErrorDetail) => void;
}): RankingProvider & StudioWriter & ModelCatalog & { readonly id: "openrouter" } {
  let zdrCache: { readonly at: number; readonly value: readonly Endpoint[] } | undefined;
  const modelCache = new Map<string, { readonly at: number; readonly value: ModelInfo }>();
  const fresh = (at: number) => deps.clock.now().getTime() - at <= ZDR_CACHE_MS;

  async function get(apiKey: string, path: string): Promise<HttpResponse | undefined> {
    try {
      return await deps.http.request({
        url: `${BASE}${path}`,
        headers: { authorization: `Bearer ${apiKey}` },
      });
    } catch (error) {
      deps.report?.(networkErrorDetail("openrouter", error));
      return undefined;
    }
  }

  /** Servidores ZDR sin retención de seguridad; solo se guarda en memoria una lista válida. */
  async function zdrList(apiKey: string): Promise<Lookup<readonly Endpoint[], "forbidden" | "unavailable">> {
    if (zdrCache !== undefined && fresh(zdrCache.at)) return { ok: true, value: zdrCache.value };
    const res = await get(apiKey, "/endpoints/zdr");
    if (res === undefined) return { ok: false, error: "unavailable" };
    if (res.status === 401 || res.status === 403) return { ok: false, error: "forbidden" };
    const data = parseJson(res.body).data;
    if (res.status !== 200 || !Array.isArray(data)) return { ok: false, error: "unavailable" };
    const value = endpoints(asArray(data).filter((e) => e.safety_retention === false));
    zdrCache = { at: deps.clock.now().getTime(), value };
    return { ok: true, value };
  }

  /** Lo que importa de un modelo: si lee archivos y qué servidores dan salida estricta. */
  async function modelInfo(
    apiKey: string,
    model: string,
  ): Promise<Lookup<ModelInfo, "not_found" | "unavailable">> {
    const slug = modelSlug(model);
    const cached = modelCache.get(slug);
    if (cached !== undefined && fresh(cached.at)) return { ok: true, value: cached.value };
    const res = await get(apiKey, `/models/${slug}/endpoints`);
    if (res === undefined) return { ok: false, error: "unavailable" };
    if (res.status === 404) return { ok: false, error: "not_found" };
    const data = asRecord(parseJson(res.body).data);
    if (res.status !== 200 || !Array.isArray(data.endpoints)) return { ok: false, error: "unavailable" };
    const modalities = asRecord(data.architecture).input_modalities;
    const value: ModelInfo = {
      fileInput: Array.isArray(modalities) && modalities.includes("file"),
      strict: endpoints(
        asArray(data.endpoints).filter(
          (e) =>
            Array.isArray(e.supported_parameters) &&
            STRICT_PARAMS.some((p) => (e.supported_parameters as unknown[]).includes(p)),
        ),
      ),
    };
    modelCache.set(slug, { at: deps.clock.now().getTime(), value });
    return { ok: true, value };
  }

  const isPrivate = (zdr: readonly Endpoint[]) => (e: Endpoint) =>
    zdr.some((z) => z.modelId === e.modelId && z.tag === e.tag);

  /**
   * Los `tag` de los servidores del modelo que cumplen todo: privados sin retención y con salida estricta (y lectura
   * propia de archivos si `needsFile`). Si no hay ninguno o no se puede saber, no se envía nada.
   */
  async function allowedServers(
    credential: AiCredential,
    needsFile: boolean,
  ): Promise<Lookup<readonly string[], RankingError>> {
    if (credential.model === undefined) return { ok: false, error: "model_unavailable" };
    const info = await modelInfo(credential.apiKey, credential.model);
    if (!info.ok)
      return { ok: false, error: info.error === "not_found" ? "model_unavailable" : "unavailable" };
    if (needsFile && !info.value.fileInput) return { ok: false, error: "model_unavailable" };
    const zdr = await zdrList(credential.apiKey);
    if (!zdr.ok) return { ok: false, error: zdr.error === "forbidden" ? "model_unavailable" : "unavailable" };
    const tags = [...new Set(info.value.strict.filter(isPrivate(zdr.value)).map((e) => e.tag))];
    return tags.length > 0 ? { ok: true, value: tags } : { ok: false, error: "model_unavailable" };
  }

  /** Una llamada a `/chat/completions` con salida estricta según `schema`: el texto, o el error ya mapeado. */
  async function complete(
    credential: AiCredential,
    content: readonly Record<string, unknown>[],
    schema: { readonly name: string; readonly value: unknown },
    signal: AbortSignal,
    options: { readonly pdf?: boolean } = {},
  ): Promise<TextOutcome> {
    const servers = await allowedServers(credential, options.pdf === true);
    if (!servers.ok) return servers;
    let res: HttpResponse;
    try {
      res = await deps.http.request({
        url: `${BASE}/chat/completions`,
        method: "POST",
        signal,
        headers: {
          authorization: `Bearer ${credential.apiKey}`,
          "content-type": "application/json",
          "http-referer": deps.siteUrl,
          "x-openrouter-title": "Búsqueda de empleo",
        },
        body: JSON.stringify({
          model: credential.model,
          messages: [{ role: "user", content }],
          response_format: {
            type: "json_schema",
            json_schema: { name: schema.name, strict: true, schema: schema.value },
          },
          provider: { zdr: true, data_collection: "deny", require_parameters: true, only: servers.value },
          ...(options.pdf === true ? { plugins: [{ id: "file-parser", pdf: { engine: "native" } }] } : {}),
        }),
      });
    } catch (error) {
      deps.report?.(networkErrorDetail("openrouter", error));
      return { ok: false, error: "unavailable" };
    }
    const data = parseJson(res.body);
    if (res.status !== 200) {
      deps.report?.(safeDetail(res.status, asRecord(data.error)));
      return { ok: false, error: mapError(res.status, asRecord(data.error)) };
    }
    // Un 200 puede traer el error adentro, arriba o en la elección (research R7).
    const top = asRecord(data.error);
    const [choice] = asArray(data.choices);
    const inner = data.error !== undefined ? top : asRecord(choice?.error);
    if (data.error !== undefined || choice?.error !== undefined) {
      deps.report?.(safeDetail(res.status, inner));
      return { ok: false, error: mapError(typeof inner.code === "number" ? inner.code : 0, inner) };
    }
    if (choice === undefined) return { ok: false, error: "invalid_output" };
    const message = asRecord(choice.message);
    if (typeof message.refusal === "string" && message.refusal.trim() !== "")
      return { ok: false, error: "refused" };
    if (choice.finish_reason !== "stop" || typeof message.content !== "string")
      return { ok: false, error: "invalid_output" };
    return { ok: true, text: message.content };
  }

  return {
    id: "openrouter",

    async validateKey(apiKey) {
      const res = await get(apiKey, "/key");
      return res?.status === 200;
    },

    async checkModel(apiKey, raw): Promise<ModelCheck> {
      const parsed = validateOpenRouterModel(raw);
      if (!parsed.ok) return parsed.error === "free" ? "free" : "not_found";
      const info = await modelInfo(apiKey, parsed.model);
      if (!info.ok) return info.error;
      if (!info.value.fileInput) return "no_file_input";
      if (info.value.strict.length === 0) return "no_private_endpoint";
      const zdr = await zdrList(apiKey);
      if (!zdr.ok) return zdr.error === "forbidden" ? "privacy_unverifiable" : "unavailable";
      return info.value.strict.some(isPrivate(zdr.value)) ? "ok" : "no_private_endpoint";
    },

    async rank(credential, request, signal) {
      const outcome = await complete(
        credential,
        [
          {
            type: "file",
            file: { filename: "cv.pdf", file_data: `data:application/pdf;base64,${base64(request.cvPdf)}` },
          },
          { type: "text", text: request.instructions },
        ],
        { name: "rankings", value: PORTABLE_RANKING_SCHEMA },
        signal,
        { pdf: true },
      );
      return outcome.ok ? toOutcome(outcome.text, request.vacancies) : outcome;
    },

    // Estudio de LinkedIn (002 y 003): solo texto, sin PDF ni lector; mismas reglas de privacidad.
    async draftPost(credential, request, signal) {
      const outcome = await complete(
        credential,
        text(buildDraftInstructions(request)),
        named("post_draft", POST_DRAFT_SCHEMA),
        signal,
      );
      return draftOutcome("openrouter", outcome, deps.report);
    },

    async nextQuestion(credential, request, signal) {
      const outcome = await complete(
        credential,
        text(buildInterviewInstructions(request)),
        named("interview_question", INTERVIEW_SCHEMA),
        signal,
      );
      return interviewOutcome("openrouter", outcome, request.recentQuestions, deps.report);
    },

    async draftComments(credential, request, signal) {
      const outcome = await complete(
        credential,
        text(buildCommentsInstructions(request)),
        named("post_comments", COMMENTS_SCHEMA),
        signal,
      );
      return commentsOutcome("openrouter", outcome, deps.report);
    },

    async draftReply(credential, request, signal) {
      const outcome = await complete(
        credential,
        text(buildReplyInstructions(request)),
        named("comment_reply", REPLY_SCHEMA),
        signal,
      );
      return replyOutcome("openrouter", outcome, deps.report);
    },

    async classifyPeople(credential, request, signal) {
      const outcome = await complete(
        credential,
        text(buildClassifyInstructions(request)),
        named("people_classes", CLASSIFY_SCHEMA),
        signal,
      );
      return classifyOutcome("openrouter", outcome, request, deps.report);
    },

    async scoreProfile(credential, request, signal) {
      const outcome = await complete(
        credential,
        text(buildProfileScoreInstructions(request)),
        named("profile_score", PROFILE_SCORE_SCHEMA),
        signal,
      );
      return profileScoreOutcome("openrouter", outcome, deps.report);
    },

    async proposeProfile(credential, request, signal) {
      const outcome = await complete(
        credential,
        text(buildProfileProposalInstructions(request)),
        named("profile_proposals", PROFILE_PROPOSAL_SCHEMA),
        signal,
      );
      return profileProposalOutcome("openrouter", outcome, request, deps.report);
    },
  };
}

const text = (instructions: string) => [{ type: "text", text: instructions }];
const named = (name: string, value: unknown) => ({ name, value });

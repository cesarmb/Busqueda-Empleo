// Fase 5, Métricas (003, historia 3, FR-017 a FR-020). Primero la lectura sin costo de Publora; el respaldo con Apify
// cuesta (💲) y solo corre con confirm=yes. Medir un post publicado lo pasa a Medido.
import type { Clock } from "../../domain/ports.js";
import { type AiProvider, providerList } from "../../domain/ranking-provider.js";
import { classifyHeadline, groupFor } from "../../domain/studio/classify.js";
import { studioErrorMessage } from "../../domain/studio/messages.js";
import { metricsNote, type PostReadings, summarizeMetrics } from "../../domain/studio/metrics.js";
import type { PublishingService } from "../../domain/studio/publishing-port.js";
import type { LinkedInReader } from "../../domain/studio/reader-port.js";
import type { Draft, EngagerClass, Schedule, WeekPlan } from "../../domain/studio/types.js";
import { shiftWeek, weekOf } from "../../domain/studio/week.js";
import type { StudioWriter } from "../../domain/studio/writer-port.js";
import { callWithRetries } from "../../jobs/ai-call.js";
import type { ConnectionsRepo } from "../../storage/repositories/connections.js";
import { aiTool } from "../../storage/repositories/connections.js";
import type { ConsentsRepo } from "../../storage/repositories/consents.js";
import type { StudioDraftsRepo } from "../../storage/repositories/studio-drafts.js";
import type { StudioEngagersRepo } from "../../storage/repositories/studio-engagers.js";
import type { StudioMetricsRepo } from "../../storage/repositories/studio-metrics.js";
import type { StudioSchedulesRepo } from "../../storage/repositories/studio-schedules.js";
import type { StudioSettingsRepo } from "../../storage/repositories/studio-settings.js";
import type { StudioWeeksRepo } from "../../storage/repositories/studio-weeks.js";
import { ACCOUNT_LIMITS } from "../../validation/studio-plan.js";
import type { AppResponse, AuthedRouteContext, Router } from "../router.js";
import type { SafeHtml } from "../views/html.js";
import { metricsPhase, POST_GONE } from "../views/linkedin-metrics.js";
import { publishingMessage } from "../views/linkedin-schedule.js";
import { htmlResponse } from "./auth.js";
import { hasStudioConsent } from "./studio-consent.js";

export interface MetricsDeps {
  readonly connections: ConnectionsRepo;
  readonly drafts: StudioDraftsRepo;
  readonly weeks: StudioWeeksRepo;
  readonly settings: StudioSettingsRepo;
  readonly schedules: StudioSchedulesRepo;
  readonly metrics: StudioMetricsRepo;
  readonly publishing: PublishingService;
  readonly reader: LinkedInReader;
  /** 003, historia 4: quién interactuó. */
  readonly clock: Clock;
  readonly consents: ConsentsRepo;
  readonly engagers: StudioEngagersRepo;
  readonly writers: ReadonlyMap<AiProvider, StudioWriter>;
}

type Render = (
  ctx: AuthedRouteContext,
  status: number,
  message?: string,
  forced?: { readonly phase: "metrics" },
) => AppResponse;

const isPublished = (d: Draft) => d.status === "published" || d.status === "measured";

/** Los posts publicados de la semana con su programación, su tipo de contenido y sus lecturas. */
function weekPosts(deps: MetricsDeps, userId: string, week: string) {
  const plan = deps.weeks.get(userId, week);
  return deps.drafts
    .listForWeek(userId, week)
    .filter(isPublished)
    .map((draft) => {
      const day = draft.dayIndex === null ? undefined : plan?.days[draft.dayIndex];
      return {
        draft,
        schedule: deps.schedules.current(userId, draft.id),
        readings: {
          draftId: draft.id,
          formulaId: draft.formulaId,
          pillar: day?.mode === "post" ? day.pillar : null,
          readings: deps.metrics.list(userId, draft.id),
        } satisfies PostReadings,
      };
    });
}

/** El resumen de la barra de fases (FR-020). */
export function metricsIndicator(deps: MetricsDeps, userId: string, week: string): string {
  const posts = weekPosts(deps, userId, week);
  return metricsNote(summarizeMetrics(posts.map((p) => p.readings)).week, posts.length);
}

export function metricsContent(ctx: AuthedRouteContext, deps: MetricsDeps, week: string): SafeHtml {
  const posts = weekPosts(deps, ctx.session.user.id, week);
  return metricsPhase({
    session: ctx.session,
    week,
    posts: posts.map((p) => ({
      draft: p.draft,
      schedule: p.schedule,
      pillar: p.readings.pillar,
      engagers: deps.engagers.list(ctx.session.user.id, p.draft.id),
    })),
    summary: summarizeMetrics(posts.map((p) => p.readings)),
  });
}

export function registerMetricsRoutes(router: Router, deps: MetricsDeps, render: Render): void {
  const fail = (ctx: AuthedRouteContext, status: number, message: string) =>
    render(ctx, status, message, { phase: "metrics" });
  const toMetrics = (week: string): AppResponse => ({
    status: 303,
    headers: { location: `/linkedin?phase=metrics&week=${week}` },
    body: "",
  });

  /** Un post propio publicado con Publora (con su URN), o la respuesta que explica qué falta. */
  const measurable = (ctx: AuthedRouteContext) => {
    const draft = deps.drafts.get(ctx.session.user.id, ctx.params.id ?? "");
    if (draft === undefined) return { response: htmlResponse(404, "<p>No encontramos ese post.</p>") };
    const schedule = deps.schedules.current(draft.userId, draft.id);
    if (!isPublished(draft) || schedule?.postedUrn === null || schedule?.postedUrn === undefined)
      return {
        response: fail(
          ctx,
          422,
          "Ese post no salió con Publora: no tenemos su enlace de LinkedIn para medirlo.",
        ),
      };
    return { draft, schedule, postUrn: schedule.postedUrn };
  };

  const gone = (draft: Draft, schedule: Schedule) => {
    deps.schedules.update(draft.userId, schedule.id, { lastError: POST_GONE });
    return toMetrics(draft.weekStart);
  };

  const measured = (draft: Draft) => {
    if (draft.status === "published") deps.drafts.update(draft.userId, draft.id, { status: "measured" });
  };

  // Sin costo: las estadísticas de Publora (FR-017, FR-018).
  router.post("/linkedin/drafts/:id/metrics", "linkedin", async (ctx) => {
    const post = measurable(ctx);
    if ("response" in post) return post.response;
    const userId = ctx.session.user.id;
    const key = deps.connections.secretFor(userId, "publora");
    const platformId = deps.settings.get(userId).publoraPlatformId;
    if (key === undefined || platformId === null)
      return fail(ctx, 409, "Conecta tu llave de Publora en Conectar para leer las métricas sin costo.");
    const out = await deps.publishing.statistics(key, platformId, post.postUrn, new AbortController().signal);
    if (!out.ok) {
      if (out.error === "not_found") return gone(post.draft, post.schedule);
      if (out.error === "not_supported")
        return fail(
          ctx,
          422,
          "Tu plan de Publora no da estadísticas de LinkedIn. Puedes leerlas con Apify 💲.",
        );
      if (out.error === "invalid_key") deps.connections.markExpired(userId, "publora");
      const { status, text } = publishingMessage(out);
      return fail(ctx, status, text);
    }
    const m = out.value;
    if ([m.impressions, m.reactions, m.comments, m.reshares].every((v) => v === null))
      return fail(
        ctx,
        422,
        "Publora todavía no tiene números de ese post. Intenta más tarde, o léelos con Apify 💲.",
      );
    deps.metrics.add(userId, post.draft.id, { source: "publora", ...m });
    measured(post.draft);
    return toMetrics(post.draft.weekStart);
  });

  // 💲 Respaldo con Apify: reacciones, comentarios y compartidos, sin impresiones (FR-018).
  router.post("/linkedin/drafts/:id/metrics/apify", "linkedin", async (ctx) => {
    if (ctx.req.form.get("confirm") !== "yes")
      return fail(ctx, 422, "Esta lectura usa tu saldo de Apify: confírmala con su botón 💲.");
    const post = measurable(ctx);
    if ("response" in post) return post.response;
    const userId = ctx.session.user.id;
    const token = deps.connections.secretFor(userId, "apify");
    if (token === undefined) return fail(ctx, 409, "Conecta tu token de Apify en Conectar.");
    const url = post.schedule.permalink ?? `https://www.linkedin.com/feed/update/${post.postUrn}/`;
    const out = await deps.reader.post(token, url, new AbortController().signal);
    if (!out.ok) {
      if (out.error === "not_found") return gone(post.draft, post.schedule);
      if (out.error === "expired") {
        deps.connections.markExpired(userId, "apify");
        return fail(ctx, 409, "Tu token de Apify ya no sirve. Vuelve a conectarlo en Conectar.");
      }
      return fail(ctx, 503, "Apify no respondió. Intenta de nuevo en unos minutos.");
    }
    deps.metrics.add(userId, post.draft.id, {
      source: "apify",
      impressions: null,
      membersReached: null,
      reactions: out.value.reactions,
      comments: out.value.comments,
      reshares: out.value.reshares,
    });
    measured(post.draft);
    return toMetrics(post.draft.weekStart);
  });

  // ---------- Historia 4: quién interactuó (FR-021 a FR-025). ----------

  const CLASSES: readonly EngagerClass[] = ["peer", "recruiter", "buyer", "other"];
  const GROUP_NAMES = {
    reach: "alcance",
    peer: "colegas",
    buyer: "posibles clientes o reclutadores",
  } as const;
  const emptyPlan = (): WeekPlan => ({
    days: Array.from({ length: 7 }, () => ({ mode: "engage" as const })),
    accounts: [],
  });

  // 💲 Traer quién reaccionó y comentó con Apify y clasificarlo con reglas.
  router.post("/linkedin/drafts/:id/engagers", "linkedin", async (ctx) => {
    if (ctx.req.form.get("confirm") !== "yes")
      return fail(ctx, 422, "Esta consulta usa tu saldo de Apify: confírmala con su botón 💲.");
    const post = measurable(ctx);
    if ("response" in post) return post.response;
    const userId = ctx.session.user.id;
    const token = deps.connections.secretFor(userId, "apify");
    if (token === undefined) return fail(ctx, 409, "Conecta tu token de Apify en Conectar.");
    const url = post.schedule.permalink ?? `https://www.linkedin.com/feed/update/${post.postUrn}/`;
    const out = await deps.reader.engagers(token, url, 50, new AbortController().signal);
    if (!out.ok) {
      if (out.error === "expired") {
        deps.connections.markExpired(userId, "apify");
        return fail(ctx, 409, "Tu token de Apify ya no sirve. Vuelve a conectarlo en Conectar.");
      }
      if (out.error === "not_found") return gone(post.draft, post.schedule);
      return fail(ctx, 503, "Apify no respondió. Intenta de nuevo en unos minutos.");
    }
    deps.engagers.replace(
      userId,
      post.draft.id,
      out.value.map((e) => {
        const rule = classifyHeadline(e.headline, e.company);
        return { ...e, class: rule.class, classReason: rule.reason, classSource: "rules" as const };
      }),
    );
    return toMetrics(post.draft.weekStart);
  });

  /** Una persona de un post propio; ajena o inexistente → 404. */
  const engagerOf = (ctx: AuthedRouteContext) => {
    const engager = deps.engagers.get(ctx.session.user.id, ctx.params.id ?? "");
    const draft = engager === undefined ? undefined : deps.drafts.get(ctx.session.user.id, engager.draftId);
    return engager === undefined || draft === undefined ? undefined : { engager, draft };
  };

  // Corregir la clasificación (FR-022).
  router.post("/linkedin/engagers/:id/class", "linkedin", (ctx) => {
    const found = engagerOf(ctx);
    if (found === undefined) return htmlResponse(404, "<p>No encontramos a esa persona.</p>");
    const value = CLASSES.find((c) => c === ctx.req.form.get("class"));
    if (value === undefined) return fail(ctx, 422, "Elige colega, reclutador, posible cliente u otro.");
    deps.engagers.setClass(ctx.session.user.id, found.engager.id, value, "corregido a mano", "user");
    return toMetrics(found.draft.weekStart);
  });

  // 💲 La IA clasifica a quienes las reglas no pudieron (FR-023).
  router.post("/linkedin/drafts/:id/engagers/classify", "linkedin", async (ctx) => {
    if (ctx.req.form.get("confirm") !== "yes")
      return fail(ctx, 422, "Esta clasificación usa tu saldo de IA: confírmala con su botón 💲.");
    const userId = ctx.session.user.id;
    const draft = deps.drafts.get(userId, ctx.params.id ?? "");
    if (draft === undefined) return htmlResponse(404, "<p>No encontramos ese post.</p>");
    const unknown = deps.engagers.list(userId, draft.id).filter((e) => e.class === "unknown");
    if (unknown.length === 0) return fail(ctx, 422, "No hay personas sin clasificar en este post.");
    const preferred = deps.connections.preferredAi(userId);
    const writer = preferred === undefined ? undefined : deps.writers.get(preferred.provider);
    if (preferred === undefined || writer === undefined)
      return fail(ctx, 409, `Conecta tu llave de ${providerList()} en Conectar para usar la IA.`);
    if (!hasStudioConsent(deps.consents, userId, preferred.provider))
      return fail(
        ctx,
        409,
        "Acepta el consentimiento del estudio para que la IA clasifique a estas personas.",
      );
    const outcome = await callWithRetries(
      (signal) =>
        writer.classifyPeople(
          preferred.credential,
          { people: unknown.map((e) => ({ id: e.id, headline: e.headline, company: e.company })) },
          signal,
        ),
      { clock: deps.clock, signal: new AbortController().signal },
    );
    if (!outcome.ok) {
      if (outcome.error === "invalid_key") deps.connections.markExpired(userId, aiTool(preferred.provider));
      return fail(ctx, 503, studioErrorMessage(preferred.provider, outcome.error));
    }
    for (const p of outcome.value.people) deps.engagers.setClass(userId, p.id, p.class, p.reason, "ai");
    return toMetrics(draft.weekStart);
  });

  // Agregarla a las cuentas del plan de la semana siguiente, en su grupo (FR-025).
  router.post("/linkedin/engagers/:id/to-plan", "linkedin", (ctx) => {
    const found = engagerOf(ctx);
    if (found === undefined) return htmlResponse(404, "<p>No encontramos a esa persona.</p>");
    const { engager } = found;
    const group = groupFor(engager.class);
    if (group === null) return fail(ctx, 422, "Clasifícala primero para saber en qué grupo va.");
    const userId = ctx.session.user.id;
    const next = shiftWeek(weekOf(deps.clock.now()), 1);
    const plan = deps.weeks.get(userId, next) ?? emptyPlan();
    if (
      plan.accounts.some((a) => a.name === engager.name || (a.url !== null && a.url === engager.profileUrl))
    )
      return fail(ctx, 422, `${engager.name} ya está en tus cuentas de la semana del ${next}.`);
    const limit = ACCOUNT_LIMITS[group];
    if (plan.accounts.filter((a) => a.group === group).length >= limit)
      return fail(
        ctx,
        422,
        `Tu plan de la semana del ${next} ya tiene ${limit} cuentas de ${GROUP_NAMES[group]}.`,
      );
    deps.weeks.save(userId, next, {
      ...plan,
      accounts: [...plan.accounts, { group, name: engager.name, url: engager.profileUrl }],
    });
    return toMetrics(found.draft.weekStart);
  });
}

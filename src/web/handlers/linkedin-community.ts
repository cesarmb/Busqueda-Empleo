// Fase 4, Comunidad (003, historia 2, FR-010 a FR-016, FR-013a). La IA propone y la persona aprueba cada texto; solo
// ese se publica. Toda ruta que gasta (💲: IA o Apify) o publica (📣) exige confirm=yes y, antes de eso, no llama a
// nada (constitución 1.1.0). Sin el permiso de publicar, todo funciona en copiar y pegar.
import type { Clock } from "../../domain/ports.js";
import { type AiProvider, providerList } from "../../domain/ranking-provider.js";
import { postUrnFromUrl } from "../../domain/studio/linkedin-url.js";
import { studioErrorMessage } from "../../domain/studio/messages.js";
import type { PublishingService } from "../../domain/studio/publishing-port.js";
import type { LinkedInReader, ReaderError, RecentPost } from "../../domain/studio/reader-port.js";
import type { Draft, Interaction } from "../../domain/studio/types.js";
import { weekOf } from "../../domain/studio/week.js";
import { MAX_STORIES, type StudioWriter } from "../../domain/studio/writer-port.js";
import { callWithRetries } from "../../jobs/ai-call.js";
import { scoreComment } from "../../shared/humanizer/comment-score.js";
import { detectLanguage } from "../../shared/humanizer/language.js";
import type { AuditRepo } from "../../storage/repositories/audit.js";
import { aiTool, type ConnectionsRepo } from "../../storage/repositories/connections.js";
import type { ConsentsRepo } from "../../storage/repositories/consents.js";
import type { StudioDraftsRepo } from "../../storage/repositories/studio-drafts.js";
import type { StudioInteractionsRepo } from "../../storage/repositories/studio-interactions.js";
import type { StudioReceivedRepo } from "../../storage/repositories/studio-received.js";
import type { StudioSchedulesRepo } from "../../storage/repositories/studio-schedules.js";
import type { StudioSettingsRepo } from "../../storage/repositories/studio-settings.js";
import type { StudioStoriesRepo } from "../../storage/repositories/studio-stories.js";
import type { StudioVoicesRepo } from "../../storage/repositories/studio-voices.js";
import type { StudioWeeksRepo } from "../../storage/repositories/studio-weeks.js";
import {
  parseAccountIndex,
  parseGoal,
  parseInteractionText,
  parseSourceText,
} from "../../validation/studio-community.js";
import { parseReason } from "../../validation/studio-forms.js";
import type { AppResponse, AuthedRouteContext, Router } from "../router.js";
import type { SafeHtml } from "../views/html.js";
import { communityPhase } from "../views/linkedin-community.js";
import { publishingMessage } from "../views/linkedin-schedule.js";
import { htmlResponse } from "./auth.js";
import { hasStudioConsent } from "./studio-consent.js";

export interface CommunityDeps {
  readonly clock: Clock;
  readonly connections: ConnectionsRepo;
  readonly consents: ConsentsRepo;
  readonly audit: AuditRepo;
  readonly weeks: StudioWeeksRepo;
  readonly drafts: StudioDraftsRepo;
  readonly voices: StudioVoicesRepo;
  readonly stories: StudioStoriesRepo;
  readonly writers: ReadonlyMap<AiProvider, StudioWriter>;
  readonly publishing: PublishingService;
  readonly reader: LinkedInReader;
  readonly settings: StudioSettingsRepo;
  readonly schedules: StudioSchedulesRepo;
  readonly interactions: StudioInteractionsRepo;
  readonly received: StudioReceivedRepo;
}

/** Lo ya escrito o traído en el formulario de Comunidad, para no perderlo al volver a pintar. */
export interface CommunityPrefill {
  readonly url?: string;
  readonly sourceText?: string;
  readonly account?: number | null;
  readonly recentPosts?: readonly RecentPost[];
}

type Render = (
  ctx: AuthedRouteContext,
  status: number,
  message?: string,
  forced?: { readonly phase: "community"; readonly community?: CommunityPrefill },
) => AppResponse;

const canPublish = (ctx: AuthedRouteContext) => ctx.session.sections.includes("linkedin_publish");

/** Interacciones de la semana contra la meta, para la barra de fases (FR-016). */
export function communityIndicator(deps: CommunityDeps, userId: string, week: string) {
  return { done: deps.interactions.countDone(userId, week), goal: deps.settings.get(userId).weeklyGoal };
}

/** La fase Comunidad con sus datos: cuentas, interacciones, posts publicados y sus comentarios. */
export function communityContent(
  ctx: AuthedRouteContext,
  deps: CommunityDeps,
  week: string,
  prefill?: CommunityPrefill,
): SafeHtml {
  const userId = ctx.session.user.id;
  const form = ctx.req.form;
  const filled: CommunityPrefill = prefill ?? {
    url: (form.get("url") ?? "").trim(),
    sourceText: form.get("sourceText") ?? "",
    account: parseAccountIndex(form.get("account")),
  };
  const interactions = deps.interactions.listForWeek(userId, week);
  const openId = ctx.req.url.searchParams.get("interaction");
  const open = openId === null ? undefined : deps.interactions.get(userId, openId);
  const published = deps.drafts
    .listForWeek(userId, week)
    .filter((d) => d.status === "published" || d.status === "measured")
    .map((draft) => ({
      draft,
      postUrn: deps.schedules.current(userId, draft.id)?.postedUrn ?? null,
      comments: deps.received.list(userId, draft.id),
    }));
  const settings = deps.settings.get(userId);
  return communityPhase({
    session: ctx.session,
    week,
    accounts: deps.weeks.get(userId, week)?.accounts ?? [],
    interactions,
    open,
    published,
    prefill: filled,
    goal: settings.weeklyGoal,
    publish:
      canPublish(ctx) &&
      deps.connections.status(userId, "publora") === "connected" &&
      settings.publoraPlatformId !== null,
  });
}

export function registerCommunityRoutes(router: Router, deps: CommunityDeps, render: Render): void {
  const inCommunity = (community?: CommunityPrefill) => ({
    phase: "community" as const,
    ...(community ? { community } : {}),
  });
  const fail = (ctx: AuthedRouteContext, status: number, message: string) =>
    render(ctx, status, message, inCommunity());
  const confirmed = (ctx: AuthedRouteContext) => ctx.req.form.get("confirm") === "yes";
  const needsConfirm = (ctx: AuthedRouteContext) =>
    fail(ctx, 422, "Esta acción usa tu saldo: confírmala con su botón 💲.");
  const toCommunity = (week: string, interaction?: string): AppResponse => ({
    status: 303,
    headers: {
      location: `/linkedin?phase=community&week=${week}${interaction === undefined ? "" : `&interaction=${interaction}`}`,
    },
    body: "",
  });
  const thisWeek = () => weekOf(deps.clock.now());

  /** El token de Apify, o la respuesta que lleva a Conectar. */
  const apifyOf = (ctx: AuthedRouteContext): string | AppResponse =>
    deps.connections.secretFor(ctx.session.user.id, "apify") ??
    fail(ctx, 409, "Conecta tu token de Apify en Conectar para traer datos de LinkedIn.");

  const readerFailed = (ctx: AuthedRouteContext, error: ReaderError): AppResponse => {
    if (error === "expired") {
      deps.connections.markExpired(ctx.session.user.id, "apify");
      return fail(ctx, 409, "Tu token de Apify ya no sirve. Vuelve a conectarlo en Conectar.");
    }
    if (error === "not_found")
      return fail(ctx, 422, "No encontramos ese post: puede ser privado o ya no existir.");
    return fail(ctx, 503, "Apify no respondió. Intenta de nuevo en unos minutos; no se perdió nada.");
  };

  /** La IA preferida con el consentimiento vigente, o la respuesta 409 (FR-026a). */
  const writerOf = (ctx: AuthedRouteContext) => {
    const userId = ctx.session.user.id;
    const preferred = deps.connections.preferredAi(userId);
    const writer = preferred === undefined ? undefined : deps.writers.get(preferred.provider);
    if (preferred === undefined || writer === undefined)
      return {
        response: fail(ctx, 409, `Conecta tu llave de ${providerList()} en Conectar para usar la IA.`),
      };
    if (!hasStudioConsent(deps.consents, userId, preferred.provider))
      return {
        response: fail(
          ctx,
          409,
          "Acepta el consentimiento del estudio para que la IA redacte tus comentarios.",
        ),
      };
    return { preferred, writer };
  };

  // 💲 Traer el texto de un post con Apify.
  router.post("/linkedin/community/fetch-post", "linkedin", async (ctx) => {
    if (!confirmed(ctx)) return needsConfirm(ctx);
    const url = (ctx.req.form.get("url") ?? "").trim();
    if (postUrnFromUrl(url) === null) return fail(ctx, 422, "Pega el enlace de un post de LinkedIn.");
    const token = apifyOf(ctx);
    if (typeof token !== "string") return token;
    const out = await deps.reader.post(token, url, new AbortController().signal);
    if (!out.ok) return readerFailed(ctx, out.error);
    return render(
      ctx,
      200,
      "Listo: ya está el texto del post.",
      inCommunity({
        url,
        sourceText: out.value.text,
        account: parseAccountIndex(ctx.req.form.get("account")),
      }),
    );
  });

  // 💲 Los posts recientes de una cuenta del plan.
  router.post("/linkedin/community/account-posts", "linkedin", async (ctx) => {
    if (!confirmed(ctx)) return needsConfirm(ctx);
    const index = parseAccountIndex(ctx.req.form.get("account"));
    const account =
      index === null ? undefined : deps.weeks.get(ctx.session.user.id, thisWeek())?.accounts[index];
    if (account === undefined) return fail(ctx, 422, "Elige una cuenta del plan de esta semana.");
    if (account.url === null) return fail(ctx, 422, "Esa cuenta no tiene enlace de perfil en el plan.");
    const token = apifyOf(ctx);
    if (typeof token !== "string") return token;
    const out = await deps.reader.recentPosts(token, account.url, 10, new AbortController().signal);
    if (!out.ok) return readerFailed(ctx, out.error);
    return render(ctx, 200, undefined, inCommunity({ account: index, recentPosts: out.value }));
  });

  // 💲 La IA propone de 1 a 3 comentarios (FR-011).
  router.post("/linkedin/community/draft", "linkedin", async (ctx) => {
    if (!confirmed(ctx)) return needsConfirm(ctx);
    const userId = ctx.session.user.id;
    const postUrn = postUrnFromUrl(ctx.req.form.get("url") ?? "");
    if (postUrn === null) return fail(ctx, 422, "Pega el enlace de un post de LinkedIn.");
    const source = parseSourceText(ctx.req.form.get("sourceText"));
    if (!source.ok) return fail(ctx, 422, source.message);
    const ai = writerOf(ctx);
    if ("response" in ai) return ai.response;
    const outcome = await callWithRetries(
      (signal) =>
        ai.writer.draftComments(
          ai.preferred.credential,
          {
            postText: source.value,
            language: detectLanguage(source.value).language,
            voice: deps.voices.get(userId) ?? null,
            stories: deps.stories.list(userId).slice(0, MAX_STORIES),
          },
          signal,
        ),
      { clock: deps.clock, signal: new AbortController().signal },
    );
    if (!outcome.ok) {
      if (outcome.error === "invalid_key")
        deps.connections.markExpired(userId, aiTool(ai.preferred.provider));
      return fail(ctx, 503, studioErrorMessage(ai.preferred.provider, outcome.error));
    }
    const [first = ""] = outcome.value.comments;
    const week = thisWeek();
    const interaction = deps.interactions.create(userId, {
      weekStart: week,
      kind: "comment",
      targetUrn: postUrn,
      parentCommentUrn: null,
      accountIndex: parseAccountIndex(ctx.req.form.get("account")),
      content: { sourceText: source.value, options: outcome.value.comments, text: first },
    });
    return toCommunity(week, interaction.id);
  });

  /** Una interacción propia que sigue en borrador; otra → 404, una ya hecha → 422. */
  const withInteraction = (
    path: string,
    section: "linkedin" | "linkedin_publish",
    act: (ctx: AuthedRouteContext, interaction: Interaction) => AppResponse | Promise<AppResponse>,
  ) => {
    router.post(path, section, (ctx) => {
      const interaction = deps.interactions.get(ctx.session.user.id, ctx.params.id ?? "");
      if (interaction === undefined) return htmlResponse(404, "<p>No encontramos ese comentario.</p>");
      if (interaction.status === "published" || interaction.status === "done_manual")
        return fail(ctx, 422, "Ese comentario ya se publicó.");
      return act(ctx, interaction);
    });
  };

  /** El texto que se publica: el escrito en el formulario, o la propuesta elegida. */
  const chosenText = (ctx: AuthedRouteContext, interaction: Interaction) => {
    const typed = ctx.req.form.get("text");
    if (typed !== null && typed.trim() !== "") return parseInteractionText(typed);
    const choice = Number.parseInt(ctx.req.form.get("choice") ?? "0", 10);
    return parseInteractionText(interaction.content.options[choice] ?? interaction.content.text);
  };

  /** Cuenta la interacción en la semana y, si era una respuesta, marca el comentario como respondido. */
  const markDone = (
    userId: string,
    interaction: Interaction,
    text: string,
    patch: {
      status: "published" | "done_manual";
      publishedUrn?: string;
      scoreTotal: number;
      exceptionReason: string | null;
    },
  ) => {
    deps.interactions.update(userId, interaction.id, {
      ...patch,
      weekStart: thisWeek(),
      content: { ...interaction.content, text },
    });
    if (interaction.parentCommentUrn !== null)
      deps.received.markRepliedByUrn(userId, interaction.parentCommentUrn);
  };

  // 📣 Publicar el comentario o la respuesta elegidos (FR-013, FR-015).
  withInteraction("/linkedin/interactions/:id/publish", "linkedin_publish", async (ctx, interaction) => {
    const userId = ctx.session.user.id;
    if (!confirmed(ctx))
      return fail(ctx, 422, 'Revisa el texto y confirma con "Publicar": se publica en LinkedIn.');
    const text = chosenText(ctx, interaction);
    if (!text.ok) return fail(ctx, 422, text.message);
    const score = scoreComment(text.value);
    let exceptionReason: string | null = null;
    if (!score.approvable) {
      const reason = parseReason(ctx.req.form.get("reason"));
      if (!reason.ok)
        return fail(
          ctx,
          422,
          `Este texto queda debajo del umbral (${score.total}): escribe el motivo para publicarlo igual.`,
        );
      exceptionReason = reason.value;
    }
    const key = deps.connections.secretFor(userId, "publora");
    const platformId = deps.settings.get(userId).publoraPlatformId;
    if (key === undefined || platformId === null)
      return fail(ctx, 409, "Conecta tu llave de Publora y elige tu cuenta en Conectar para publicar.");
    const out = await deps.publishing.comment(
      key,
      {
        platformId,
        postUrn: interaction.targetUrn,
        message: text.value,
        ...(interaction.parentCommentUrn === null ? {} : { parentCommentUrn: interaction.parentCommentUrn }),
      },
      new AbortController().signal,
    );
    if (!out.ok) {
      if (out.error === "invalid_key") deps.connections.markExpired(userId, "publora");
      const { status, text: message } = publishingMessage(out);
      return fail(ctx, status, message);
    }
    markDone(userId, interaction, text.value, {
      status: "published",
      publishedUrn: out.value.commentUrn,
      scoreTotal: score.total,
      exceptionReason,
    });
    deps.audit.record({
      actorUserId: userId,
      action: "studio_comment_published",
      target: interaction.id,
      details: { kind: interaction.kind },
    });
    return toCommunity(thisWeek());
  });

  // Copiar y pegar: la persona lo publicó a mano y lo marca como hecho (FR-013a).
  withInteraction("/linkedin/interactions/:id/done", "linkedin", (ctx, interaction) => {
    const text = chosenText(ctx, interaction);
    if (!text.ok) return fail(ctx, 422, text.message);
    markDone(ctx.session.user.id, interaction, text.value, {
      status: "done_manual",
      scoreTotal: scoreComment(text.value).total,
      exceptionReason: null,
    });
    return toCommunity(thisWeek());
  });

  /** Un post propio publicado con su URN de LinkedIn, o la respuesta que explica qué falta. */
  const publishedPost = (ctx: AuthedRouteContext, draft: Draft | undefined) => {
    if (draft === undefined) return { response: htmlResponse(404, "<p>No encontramos ese post.</p>") };
    const postUrn = deps.schedules.current(draft.userId, draft.id)?.postedUrn ?? null;
    if ((draft.status !== "published" && draft.status !== "measured") || postUrn === null)
      return {
        response: fail(ctx, 422, "Ese post todavía no tiene su enlace de LinkedIn: prográmalo con Publora."),
      };
    return { draft, postUrn };
  };

  // 💲 Traer los comentarios de un post propio con Apify (FR-014).
  router.post("/linkedin/drafts/:id/comments", "linkedin", async (ctx) => {
    if (!confirmed(ctx)) return needsConfirm(ctx);
    const post = publishedPost(ctx, deps.drafts.get(ctx.session.user.id, ctx.params.id ?? ""));
    if ("response" in post) return post.response;
    const token = apifyOf(ctx);
    if (typeof token !== "string") return token;
    const out = await deps.reader.comments(token, post.postUrn, 100, new AbortController().signal);
    if (!out.ok) return readerFailed(ctx, out.error);
    deps.received.upsertMany(
      post.draft.userId,
      post.draft.id,
      out.value.map((c) => ({
        commentUrn: c.commentUrn,
        authorName: c.authorName,
        authorHeadline: c.authorHeadline,
        authorUrl: c.authorUrl,
        text: c.text,
        commentedAt: c.commentedAt,
        replied: c.hasReplies,
      })),
    );
    return toCommunity(post.draft.weekStart);
  });

  // 💲 La IA propone una respuesta a un comentario recibido (FR-014).
  router.post("/linkedin/received/:id/reply", "linkedin", async (ctx) => {
    if (!confirmed(ctx)) return needsConfirm(ctx);
    const userId = ctx.session.user.id;
    const comment = deps.received.get(userId, ctx.params.id ?? "");
    if (comment === undefined) return htmlResponse(404, "<p>No encontramos ese comentario.</p>");
    const post = publishedPost(ctx, deps.drafts.get(userId, comment.draftId));
    if ("response" in post) return post.response;
    const ai = writerOf(ctx);
    if ("response" in ai) return ai.response;
    const outcome = await callWithRetries(
      (signal) =>
        ai.writer.draftReply(
          ai.preferred.credential,
          {
            postText: post.draft.content.text,
            commentText: comment.text,
            language: detectLanguage(comment.text).language,
            voice: deps.voices.get(userId) ?? null,
          },
          signal,
        ),
      { clock: deps.clock, signal: new AbortController().signal },
    );
    if (!outcome.ok) {
      if (outcome.error === "invalid_key")
        deps.connections.markExpired(userId, aiTool(ai.preferred.provider));
      return fail(ctx, 503, studioErrorMessage(ai.preferred.provider, outcome.error));
    }
    const week = thisWeek();
    const interaction = deps.interactions.create(userId, {
      weekStart: week,
      kind: "reply",
      targetUrn: post.postUrn,
      parentCommentUrn: comment.commentUrn,
      accountIndex: null,
      content: { sourceText: comment.text, options: [outcome.value.reply], text: outcome.value.reply },
    });
    return toCommunity(week, interaction.id);
  });

  // La meta semanal (FR-016).
  router.post("/linkedin/goal", "linkedin", (ctx) => {
    const goal = parseGoal(ctx.req.form.get("goal"));
    if (!goal.ok) return fail(ctx, 422, goal.message);
    deps.settings.setGoal(ctx.session.user.id, goal.value);
    return toCommunity(thisWeek());
  });
}

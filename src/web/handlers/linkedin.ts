// Estudio de LinkedIn (002): la pantalla y el consentimiento propio del estudio (FR-001 a FR-003, FR-015a, FR-015b).
// Cada historia agrega aquí sus rutas. Ninguna ruta publica nada; solo las marcadas en el contrato llaman a la IA.

import { mexicoToday } from "../../domain/dates.js";
import type { Clock } from "../../domain/ports.js";
import { type AiProvider, providerList } from "../../domain/ranking-provider.js";
import { syncPlanCards } from "../../domain/studio/board.js";
import { formulaById } from "../../domain/studio/hook-formulas.js";
import { exportPlanMd, importPlanMd } from "../../domain/studio/markdown/plan-md.js";
import { exportVoiceMd, importVoiceMd } from "../../domain/studio/markdown/voice-md.js";
import { studioErrorMessage } from "../../domain/studio/messages.js";
import type { PublishingService } from "../../domain/studio/publishing-port.js";
import type { LinkedInReader } from "../../domain/studio/reader-port.js";
import { type LocalDateTime, proposeSchedule, validateScheduleTime } from "../../domain/studio/schedule.js";
import type { Draft, DraftPatch, StudioLanguage, WeekPlan } from "../../domain/studio/types.js";
import { findUnsupported } from "../../domain/studio/unsupported-facts.js";
import { isWeekStart, weekOf } from "../../domain/studio/week.js";
import { MAX_STORIES, RECENT_QUESTIONS, type StudioWriter } from "../../domain/studio/writer-port.js";
import { callWithRetries } from "../../jobs/ai-call.js";
import type { Logger } from "../../logging.js";
import { cleanMechanical } from "../../shared/humanizer/clean.js";
import { type Score, scoreText } from "../../shared/humanizer/score.js";
import type { AuditRepo } from "../../storage/repositories/audit.js";
import { aiTool, type ConnectionsRepo } from "../../storage/repositories/connections.js";
import type { ConsentsRepo } from "../../storage/repositories/consents.js";
import type { StudioDraftsRepo } from "../../storage/repositories/studio-drafts.js";
import type { StudioEngagersRepo } from "../../storage/repositories/studio-engagers.js";
import type { StudioInteractionsRepo } from "../../storage/repositories/studio-interactions.js";
import type { StudioMetricsRepo } from "../../storage/repositories/studio-metrics.js";
import type { StudioProfilesRepo } from "../../storage/repositories/studio-profiles.js";
import type { StudioReceivedRepo } from "../../storage/repositories/studio-received.js";
import type { StudioSchedulesRepo } from "../../storage/repositories/studio-schedules.js";
import type { StudioSettingsRepo } from "../../storage/repositories/studio-settings.js";
import type { StudioStoriesRepo } from "../../storage/repositories/studio-stories.js";
import type { StudioVoicesRepo } from "../../storage/repositories/studio-voices.js";
import type { StudioWeeksRepo } from "../../storage/repositories/studio-weeks.js";
import {
  parseIdea,
  parseLanguage,
  parseManualStatus,
  parseReason,
  parseText,
} from "../../validation/studio-forms.js";
import { parsePlanForm } from "../../validation/studio-plan.js";
import { checkVoice, isStoryTopic, parseStoryForm, parseVoiceForm } from "../../validation/studio-voice.js";
import { parseMultipart } from "../multipart.js";
import type { AppResponse, AuthedRouteContext, Router } from "../router.js";
import { STUDIO_PHASES, type StudioPhase, studioPage } from "../views/linkedin.js";
import { createPhase } from "../views/linkedin-create.js";
import { COPY_BLOCK_SCRIPT, DISABLE_ON_SUBMIT_SCRIPT } from "../views/linkedin-profile.js";
import { QUALITY_SCRIPT, qualityPhase } from "../views/linkedin-quality.js";
import { publishingMessage, publishPanel } from "../views/linkedin-schedule.js";
import { type PendingQuestion, strategyView } from "../views/linkedin-strategy.js";
import { STUDIO_CONSENT_TEXTS } from "../views/studio-consent-texts.js";
import { htmlResponse } from "./auth.js";
import {
  type CommunityPrefill,
  communityContent,
  communityIndicator,
  registerCommunityRoutes,
} from "./linkedin-community.js";
import { metricsContent, metricsIndicator, registerMetricsRoutes } from "./linkedin-metrics.js";
import {
  type ProfilePrefill,
  profileContent,
  profileIndicator,
  registerProfileRoutes,
} from "./linkedin-profile.js";
import { hasStudioConsent } from "./studio-consent.js";

/** Lo que una ruta impone al pintar: la fase, el borrador abierto y lo ya escrito en Comunidad. */
export interface StudioForced {
  readonly phase: StudioPhase;
  readonly draft?: Draft;
  readonly community?: CommunityPrefill;
  /** 006: lo escrito en la Fase 0 que no se pudo guardar. */
  readonly profilePrefill?: ProfilePrefill;
  /** 006: pedir la confirmación antes de borrar el perfil pegado. */
  readonly confirmDelete?: boolean;
}

export interface StudioDeps {
  readonly clock: Clock;
  readonly connections: ConnectionsRepo;
  readonly consents: ConsentsRepo;
  readonly audit: AuditRepo;
  readonly weeks: StudioWeeksRepo;
  readonly drafts: StudioDraftsRepo;
  readonly voices: StudioVoicesRepo;
  readonly stories: StudioStoriesRepo;
  /** La IA del estudio por proveedor (los mismos adaptadores del ranking). */
  readonly writers: ReadonlyMap<AiProvider, StudioWriter>;
  /** 003: publicar con Publora y leer LinkedIn con Apify. */
  readonly publishing: PublishingService;
  readonly reader: LinkedInReader;
  readonly settings: StudioSettingsRepo;
  readonly schedules: StudioSchedulesRepo;
  readonly interactions: StudioInteractionsRepo;
  readonly received: StudioReceivedRepo;
  readonly metrics: StudioMetricsRepo;
  readonly engagers: StudioEngagersRepo;
  /** Llaves de idempotencia de cada programación (research R5). */
  readonly newKey: () => string;
  /** 006: la Fase 0, Perfil. */
  readonly profiles: StudioProfilesRepo;
  readonly logger: Logger;
  /** Solo para pruebas: el tope de una calificación del perfil. */
  readonly profileAiTimeoutMs?: number;
}

/** Un plan.md cabe de sobra en 100 KB. */
const MAX_PLAN_BYTES = 100 * 1024;

const notFound = (): AppResponse => htmlResponse(404, "<p>No encontramos ese borrador.</p>");

const back = (phase: StudioPhase): AppResponse => ({
  status: 303,
  headers: { location: `/linkedin?phase=${phase}` },
  body: "",
});

const openDraft = (draft: Draft): AppResponse => {
  const phase = draft.status === "plan" || draft.status === "draft" ? "create" : "quality";
  return {
    status: 303,
    headers: { location: `/linkedin?phase=${phase}&week=${draft.weekStart}&draft=${draft.id}` },
    body: "",
  };
};

/** La calificación que se guarda con el borrador. El servidor siempre recalcula: no confía en el navegador. */
function scored(text: string, language: StudioLanguage | undefined): { score: Score; patch: DraftPatch } {
  const score = scoreText(text, language === undefined ? {} : { language });
  return {
    score,
    patch: {
      language: score.language,
      scoreTotal: score.total,
      scores: {
        burstiness: score.burstiness,
        specificity: score.specificity,
        slop: score.slop,
        fingerprint: score.fingerprint,
        voice: score.voice,
      },
    },
  };
}

const APPROVED: ReadonlySet<string> = new Set(["approved", "published", "measured"]);

/** Si cambia el texto de un borrador aprobado, pierde la aprobación y vuelve a Calidad. */
const unapproveIfChanged = (draft: Draft, text: string): DraftPatch =>
  text !== draft.content.text && APPROVED.has(draft.status)
    ? { status: "quality", approvedAt: null, exceptionReason: null }
    : {};

export function registerLinkedinRoutes(router: Router, deps: StudioDeps): void {
  const communityDeps = deps;
  const providerOf = (userId: string): AiProvider | null =>
    deps.connections.preferredAi(userId)?.provider ?? null;

  const canPublish = (ctx: AuthedRouteContext) => ctx.session.sections.includes("linkedin_publish");

  /** Lo que se ve para programar un borrador aprobado: nada sin el permiso (sigue en copiar y pegar). */
  const publishFor = (ctx: AuthedRouteContext, draft: Draft | undefined, scheduleForm?: LocalDateTime) => {
    if (draft === undefined || !canPublish(ctx) || !APPROVED.has(draft.status)) return undefined;
    const userId = ctx.session.user.id;
    const settings = deps.settings.get(userId);
    const connected =
      deps.connections.status(userId, "publora") === "connected" && settings.publoraPlatformId !== null;
    const wantsConfirm = scheduleForm !== undefined || ctx.req.url.searchParams.get("schedule") === "1";
    const proposal =
      scheduleForm ?? proposeSchedule(draft, deps.weeks.get(userId, draft.weekStart), deps.clock.now());
    const current = deps.schedules.current(userId, draft.id);
    const proposedUtc = validateScheduleTime(proposal.date, proposal.time, new Date(0));
    const sameSlot =
      proposedUtc.ok &&
      deps.schedules
        .listForUser(userId)
        .some(
          (s) => s.draftId !== draft.id && s.status === "scheduled" && s.scheduledAt === proposedUtc.utcIso,
        );
    return publishPanel(ctx.session, draft, {
      connected,
      accountName: settings.publoraAccountName,
      schedule: current,
      confirm: wantsConfirm && current === undefined ? { ...proposal, sameSlot } : undefined,
    });
  };

  const render = (
    ctx: AuthedRouteContext,
    status: number,
    message?: string,
    forced?: StudioForced,
    interview?: PendingQuestion,
    scheduleForm?: LocalDateTime,
  ): AppResponse => {
    const userId = ctx.session.user.id;
    const params = ctx.req.url.searchParams;
    const requested = params.get("phase") ?? "";
    const phase =
      forced?.phase ??
      ((STUDIO_PHASES as readonly string[]).includes(requested) ? (requested as StudioPhase) : "strategy");
    const asked = params.get("week") ?? "";
    const week = forced?.draft?.weekStart ?? (isWeekStart(asked) ? asked : weekOf(deps.clock.now()));
    const draftId = forced?.draft?.id ?? params.get("draft");
    const draft = draftId === null ? undefined : deps.drafts.get(userId, draftId);
    if (draftId !== null && draft === undefined) return notFound();
    const provider = providerOf(userId);
    const consented = provider !== null && hasStudioConsent(deps.consents, userId, provider);
    const phaseContent =
      phase === "profile"
        ? profileContent(ctx, deps, forced?.profilePrefill, forced?.confirmDelete === true)
        : phase === "community"
          ? communityContent(ctx, communityDeps, week, forced?.community)
          : phase === "metrics"
            ? metricsContent(ctx, deps, week)
            : phase === "quality"
              ? qualityPhase(ctx.session, draft, publishFor(ctx, draft, scheduleForm))
              : phase === "create"
                ? createPhase(ctx.session, draft, { canGenerate: provider !== null && consented })
                : strategyView({
                    session: ctx.session,
                    week,
                    plan: deps.weeks.get(userId, week),
                    voice: deps.voices.get(userId),
                    stories: deps.stories.list(userId),
                    canInterview: provider !== null && consented,
                    ...(interview === undefined ? {} : { interview }),
                  });
    return htmlResponse(
      status,
      studioPage({
        session: ctx.session,
        phase,
        week,
        plan: deps.weeks.get(userId, week),
        drafts: deps.drafts.listForWeek(userId, week),
        schedules: new Map(
          deps.schedules
            .listForUser(userId)
            .filter((s) => s.status !== "cancelled" && s.status !== "failed")
            .map((s) => [s.draftId, s]),
        ),
        today: mexicoToday(deps.clock.now()),
        community: communityIndicator(communityDeps, userId, week),
        metricsNote: metricsIndicator(deps, userId, week),
        profileNote: profileIndicator(deps, userId),
        provider,
        consented,
        ...(message === undefined ? {} : { message }),
        phaseContent,
        ...(phase === "quality" ? { scripts: [QUALITY_SCRIPT] } : {}),
        ...(phase === "profile" ? { scripts: [DISABLE_ON_SUBMIT_SCRIPT, COPY_BLOCK_SCRIPT] } : {}),
      }),
    );
  };

  router.get("/linkedin", "linkedin", (ctx) => render(ctx, 200));

  router.post("/linkedin/consent", "linkedin", (ctx) => {
    const userId = ctx.session.user.id;
    const provider = providerOf(userId);
    if (provider === null) {
      return htmlResponse(409, `<p>Conecta primero tu llave de ${providerList()} en Conectar.</p>`);
    }
    const { version } = STUDIO_CONSENT_TEXTS[provider];
    deps.consents.grant(userId, provider, version, "studio");
    deps.audit.record({
      actorUserId: userId,
      action: "cv_consent_granted",
      target: userId,
      details: { provider, textVersion: version, purpose: "studio" },
    });
    return back(ctx.req.form.get("phase") === "strategy" ? "strategy" : "create");
  });

  router.post("/linkedin/consent/revoke", "linkedin", (ctx) => {
    const userId = ctx.session.user.id;
    const provider = providerOf(userId);
    if (provider !== null && deps.consents.revoke(userId, provider, "studio")) {
      deps.audit.record({
        actorUserId: userId,
        action: "cv_consent_revoked",
        target: userId,
        details: { provider, purpose: "studio" },
      });
    }
    return back(ctx.req.form.get("phase") === "strategy" ? "strategy" : "create");
  });
  // ---------- Fase 3: Calidad (historia 1). Nada de esto llama a la IA ni publica. ----------

  router.post("/linkedin/score", "linkedin", (ctx) => {
    const text = parseText(ctx.req.form.get("text"));
    if (!text.ok) return htmlResponse(422, `<p>${text.message}</p>`);
    const language = parseLanguage(ctx.req.form.get("language"));
    const score = scoreText(text.value, language === undefined ? {} : { language });
    return {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      body: JSON.stringify(score),
    };
  });

  router.post("/linkedin/drafts", "linkedin", (ctx) => {
    const userId = ctx.session.user.id;
    const week = weekOf(deps.clock.now());
    const language = parseLanguage(ctx.req.form.get("language"));
    if (ctx.req.form.get("destination") === "quality") {
      const text = parseText(ctx.req.form.get("text"));
      if (!text.ok) return render(ctx, 422, text.message);
      const { patch } = scored(text.value, language);
      const draft = deps.drafts.create(userId, {
        weekStart: week,
        dayIndex: null,
        status: "quality",
        language: patch.language ?? "es",
        formulaId: null,
        content: { idea: "", hooks: [], chosenHook: null, text: text.value, unsupported: [] },
      });
      deps.drafts.update(userId, draft.id, patch);
      return openDraft(draft);
    }
    // Una tarjeta del plan se abre en Creación.
    const cardId = ctx.req.form.get("card");
    if (cardId !== null) {
      const card = deps.drafts.get(userId, cardId);
      if (card === undefined) return notFound();
      if (card.status === "plan") deps.drafts.update(userId, card.id, { status: "draft" });
      return openDraft({ ...card, status: card.status === "plan" ? "draft" : card.status });
    }
    const idea = parseIdea(ctx.req.form.get("idea"));
    if (!idea.ok) return render(ctx, 422, idea.message);
    const formula = formulaById(ctx.req.form.get("formula") ?? "");
    const draft = deps.drafts.create(userId, {
      weekStart: week,
      dayIndex: null,
      status: "draft",
      language: language ?? "es",
      formulaId: formula?.id ?? null,
      content: { idea: idea.value, hooks: [], chosenHook: null, text: "", unsupported: [] },
    });
    return openDraft(draft);
  });

  /** Guarda el texto y el idioma del formulario (con su nueva nota) antes de cualquier acción de Calidad. */
  const saveText = async (
    ctx: AuthedRouteContext,
    draft: Draft,
  ): Promise<Draft | { readonly error: string }> => {
    const raw = ctx.req.form.get("text");
    const language = parseLanguage(ctx.req.form.get("language"));
    if (raw === null && language === undefined) return draft;
    const text = raw === null ? { ok: true as const, value: draft.content.text } : parseText(raw);
    if (!text.ok) return { error: text.message };
    const released = await releaseIfEdited(draft, text.value);
    if (released !== null) return { error: released };
    const { patch } = scored(text.value, language ?? draft.language);
    deps.drafts.update(draft.userId, draft.id, {
      ...patch,
      ...unapproveIfChanged(draft, text.value),
      content: { ...draft.content, text: text.value },
    });
    return deps.drafts.get(draft.userId, draft.id) ?? draft;
  };

  /**
   * FR-003: cambiar el texto de un borrador programado cancela su programación (y luego pierde la aprobación). Si ya
   * salió, no se cancela nada: se avisa y el texto no cambia. Devuelve el mensaje de error, o null.
   */
  const releaseIfEdited = async (draft: Draft, text: string): Promise<string | null> => {
    if (text === draft.content.text) return null;
    const current = deps.schedules.current(draft.userId, draft.id);
    if (current === undefined) return null;
    if (current.status === "published") return "Ese post ya salió en LinkedIn; edítalo allá.";
    const key = deps.connections.secretFor(draft.userId, "publora");
    if (key === undefined)
      return "Tu llave de Publora no está vigente; reconéctala para cancelar la programación.";
    const out = await deps.publishing.cancel(key, current.postGroupId, new AbortController().signal);
    if (!out.ok) return publishingMessage(out).text;
    if (out.value === "already_published") {
      deps.schedules.update(draft.userId, current.id, { status: "published" });
      deps.drafts.update(draft.userId, draft.id, { status: "published" });
      return "Ese post ya salió en LinkedIn; edítalo allá.";
    }
    deps.schedules.update(draft.userId, current.id, { status: "cancelled" });
    deps.audit.record({
      actorUserId: draft.userId,
      action: "studio_post_unscheduled",
      target: draft.id,
      details: { reason: "edited" },
    });
    return null;
  };

  /** Rutas sobre un borrador propio; uno ajeno o inexistente responde 404. */
  const withDraft = (
    path: string,
    act: (ctx: AuthedRouteContext, draft: Draft) => AppResponse | Promise<AppResponse>,
  ): void => {
    router.post(path, "linkedin", (ctx) => {
      const draft = deps.drafts.get(ctx.session.user.id, ctx.params.id ?? "");
      return draft === undefined ? notFound() : act(ctx, draft);
    });
  };

  const inQuality = (draft: Draft) => ({ phase: "quality" as const, draft });
  const inCreate = (draft: Draft) => ({ phase: "create" as const, draft });
  const inCreation = (draft: Draft) => draft.status === "plan" || draft.status === "draft";

  /**
   * Guarda lo que venga del formulario de Creación: idea, fórmula, idioma, gancho elegido y texto (que aquí puede
   * estar vacío). Cambiar de gancho reemplaza la apertura del texto sin llamar a la IA (FR-017).
   */
  const saveCreation = (ctx: AuthedRouteContext, draft: Draft): Draft | { readonly error: string } => {
    const form = ctx.req.form;
    const idea =
      form.get("idea") === null
        ? { ok: true as const, value: draft.content.idea }
        : parseIdea(form.get("idea"));
    if (!idea.ok) return { error: idea.message };
    const formulaRaw = form.get("formula");
    const formula = formulaRaw === null ? undefined : formulaById(formulaRaw);
    if (formulaRaw !== null && formulaRaw !== "" && formula === undefined)
      return { error: "Esa fórmula no existe." };
    const rawText = form.get("text");
    if (rawText !== null && rawText.length > 20_000) return { error: "El texto es demasiado largo." };
    let text = (rawText ?? draft.content.text).replace(/\r\n/g, "\n");
    let chosenHook = draft.content.chosenHook;
    const asked = Number.parseInt(form.get("chosenHook") ?? "", 10);
    const { hooks } = draft.content;
    if (Number.isInteger(asked) && asked >= 0 && asked < hooks.length && asked !== chosenHook) {
      const current = chosenHook === null ? undefined : hooks[chosenHook];
      const next = hooks[asked] ?? "";
      text =
        current !== undefined && text.startsWith(current)
          ? next + text.slice(current.length)
          : `${next}\n\n${text}`;
      chosenHook = asked;
    }
    const language = parseLanguage(form.get("language"));
    deps.drafts.update(draft.userId, draft.id, {
      ...(formulaRaw === null ? {} : { formulaId: formula?.id ?? null }),
      ...(language === undefined ? {} : { language }),
      // Escribir sobre una tarjeta del plan la pasa a Borrador.
      ...(draft.status === "plan" && text.trim() !== "" ? { status: "draft" as const } : {}),
      content: { ...draft.content, idea: idea.value, text, chosenHook },
    });
    return deps.drafts.get(draft.userId, draft.id) ?? draft;
  };

  withDraft("/linkedin/drafts/:id", async (ctx, draft) => {
    if (inCreation(draft)) {
      const created = saveCreation(ctx, draft);
      if ("error" in created) return render(ctx, 422, created.error, inCreate(draft));
      return openDraft(created);
    }
    const saved = await saveText(ctx, draft);
    if ("error" in saved) return render(ctx, 422, saved.error, inQuality(draft));
    return openDraft(saved);
  });

  withDraft("/linkedin/drafts/:id/clean", async (ctx, draft) => {
    const saved = await saveText(ctx, draft);
    if ("error" in saved) return render(ctx, 422, saved.error, inQuality(draft));
    const text = cleanMechanical(saved.content.text);
    const released = await releaseIfEdited(saved, text);
    if (released !== null) return render(ctx, 422, released, inQuality(saved));
    const { patch } = scored(text, saved.language);
    deps.drafts.update(saved.userId, saved.id, {
      ...patch,
      ...unapproveIfChanged(saved, text),
      content: { ...saved.content, text },
    });
    return openDraft(saved);
  });

  withDraft("/linkedin/drafts/:id/approve", async (ctx, draft) => {
    const saved = await saveText(ctx, draft);
    if ("error" in saved) return render(ctx, 422, saved.error, inQuality(draft));
    const { score, patch } = scored(saved.content.text, saved.language);
    if (!score.approvable) {
      return render(ctx, 422, `Todavía no se puede aprobar. ${score.missing.join(" ")}`, inQuality(saved));
    }
    deps.drafts.update(saved.userId, saved.id, {
      ...patch,
      status: "approved",
      approvedAt: deps.clock.now().toISOString(),
      exceptionReason: null,
    });
    return openDraft({ ...saved, status: "approved" });
  });

  withDraft("/linkedin/drafts/:id/approve-exception", async (ctx, draft) => {
    const saved = await saveText(ctx, draft);
    if ("error" in saved) return render(ctx, 422, saved.error, inQuality(draft));
    const reason = parseReason(ctx.req.form.get("reason"));
    if (!reason.ok) return render(ctx, 422, reason.message, inQuality(saved));
    const { patch } = scored(saved.content.text, saved.language);
    deps.drafts.update(saved.userId, saved.id, {
      ...patch,
      status: "approved",
      approvedAt: deps.clock.now().toISOString(),
      exceptionReason: reason.value,
    });
    return openDraft({ ...saved, status: "approved" });
  });

  withDraft("/linkedin/drafts/:id/status", (ctx, draft) => {
    const status = parseManualStatus(ctx.req.form.get("status"));
    if (!status.ok) return render(ctx, 422, status.message, inQuality(draft));
    if (!APPROVED.has(draft.status))
      return render(ctx, 422, "Primero aprueba el borrador.", inQuality(draft));
    deps.drafts.update(draft.userId, draft.id, { status: status.value });
    return openDraft({ ...draft, status: status.value });
  });

  withDraft("/linkedin/drafts/:id/delete", (ctx, draft) => {
    deps.drafts.remove(ctx.session.user.id, draft.id);
    return back("quality");
  });
  // ---------- Fase 2: Creación (historia 2). Solo "Generar" llama a la IA (💲). ----------

  withDraft("/linkedin/drafts/:id/generate", async (ctx, draft) => {
    const userId = ctx.session.user.id;
    const created = saveCreation(ctx, draft);
    if ("error" in created) return render(ctx, 422, created.error, inCreate(draft));
    const preferred = deps.connections.preferredAi(userId);
    const writer = preferred === undefined ? undefined : deps.writers.get(preferred.provider);
    if (preferred === undefined || writer === undefined) {
      return render(
        ctx,
        409,
        `Conecta tu llave de ${providerList()} en Conectar para usar la IA.`,
        inCreate(created),
      );
    }
    // Sin el consentimiento del estudio no sale nada de tus datos (FR-015a), aunque tengas el del ranking.
    if (!hasStudioConsent(deps.consents, userId, preferred.provider)) {
      return render(
        ctx,
        409,
        "Acepta el consentimiento del estudio para que la IA escriba contigo.",
        inCreate(created),
      );
    }
    const formula = formulaById(created.formulaId ?? "");
    if (formula === undefined) return render(ctx, 422, "Elige una fórmula de gancho.", inCreate(created));
    if (created.content.idea.trim() === "")
      return render(ctx, 422, "Escribe la idea del post.", inCreate(created));

    const voice = deps.voices.get(userId) ?? null;
    const stories = deps.stories.list(userId).slice(0, MAX_STORIES);
    const outcome = await callWithRetries(
      (signal) =>
        writer.draftPost(
          preferred.credential,
          { idea: created.content.idea, formula, language: created.language, voice, stories },
          signal,
        ),
      { clock: deps.clock, signal: new AbortController().signal },
    );
    if (!outcome.ok) {
      if (outcome.error === "invalid_key") deps.connections.markExpired(userId, aiTool(preferred.provider));
      return render(ctx, 503, studioErrorMessage(preferred.provider, outcome.error), inCreate(created));
    }
    const [first = ""] = outcome.value.hooks;
    const text = `${first}\n\n${outcome.value.body}`;
    const sources = [
      created.content.idea,
      ...(voice === null
        ? []
        : [voice.whoIAm, voice.audience, voice.tone, ...voice.wordsIUse, ...voice.topics]),
      ...stories.map((story) => story.answer),
    ];
    deps.drafts.update(userId, created.id, {
      content: {
        ...created.content,
        hooks: outcome.value.hooks,
        chosenHook: 0,
        text,
        unsupported: findUnsupported(text, sources),
      },
    });
    return openDraft(created);
  });

  withDraft("/linkedin/drafts/:id/to-quality", (ctx, draft) => {
    const created = inCreation(draft) ? saveCreation(ctx, draft) : draft;
    if ("error" in created) return render(ctx, 422, created.error, inCreate(draft));
    if (created.content.text.trim() === "")
      return render(ctx, 422, "Escribe o genera el texto antes de revisarlo.", inCreate(created));
    const { patch } = scored(created.content.text, created.language);
    deps.drafts.update(created.userId, created.id, { ...patch, status: "quality" });
    return openDraft({ ...created, status: "quality" });
  });
  // ---------- 003, historia 1: programar con Publora. Publican algo visible: permiso y confirm=yes (📣). ----------

  /** La llave y la cuenta de Publora, o la respuesta 409 que lleva a Conectar. */
  const publoraOf = (ctx: AuthedRouteContext, draft: Draft) => {
    const userId = ctx.session.user.id;
    const key = deps.connections.secretFor(userId, "publora");
    const platformId = deps.settings.get(userId).publoraPlatformId;
    if (key === undefined || platformId === null) {
      return {
        response: render(
          ctx,
          409,
          "Conecta tu llave de Publora y elige tu cuenta de LinkedIn en Conectar para programar.",
          inQuality(draft),
        ),
      };
    }
    return { key, platformId };
  };

  /** Traduce un error de Publora; una llave rechazada queda vencida en Conectar. */
  const publoraFailed = (
    ctx: AuthedRouteContext,
    draft: Draft,
    failure: Parameters<typeof publishingMessage>[0],
  ) => {
    if (failure.error === "invalid_key") deps.connections.markExpired(ctx.session.user.id, "publora");
    const { status, text } = publishingMessage(failure);
    return render(ctx, status, text, inQuality(draft));
  };

  const confirmed = (ctx: AuthedRouteContext) => ctx.req.form.get("confirm") === "yes";
  const scheduleFormOf = (ctx: AuthedRouteContext): LocalDateTime => ({
    date: (ctx.req.form.get("date") ?? "").trim(),
    time: (ctx.req.form.get("time") ?? "").trim(),
  });

  const withPublish = (
    path: string,
    act: (ctx: AuthedRouteContext, draft: Draft) => AppResponse | Promise<AppResponse>,
  ): void => {
    router.post(path, "linkedin_publish", (ctx) => {
      const draft = deps.drafts.get(ctx.session.user.id, ctx.params.id ?? "");
      return draft === undefined ? notFound() : act(ctx, draft);
    });
  };

  withPublish("/linkedin/drafts/:id/schedule", async (ctx, draft) => {
    const form = scheduleFormOf(ctx);
    if (draft.status !== "approved")
      return render(ctx, 422, "Primero aprueba el borrador; solo se programa lo aprobado.", inQuality(draft));
    if (deps.schedules.current(draft.userId, draft.id) !== undefined)
      return render(ctx, 422, "Este borrador ya está programado.", inQuality(draft));
    if (!confirmed(ctx))
      return render(
        ctx,
        422,
        "Revisa el texto, la cuenta y la hora, y confirma para programarlo.",
        inQuality(draft),
        undefined,
        form,
      );
    const when = validateScheduleTime(form.date, form.time, deps.clock.now());
    if (!when.ok) return render(ctx, 422, when.message, inQuality(draft), undefined, form);
    const publora = publoraOf(ctx, draft);
    if ("response" in publora) return publora.response;
    const idempotencyKey = deps.newKey();
    const out = await deps.publishing.schedule(
      publora.key,
      {
        platformId: publora.platformId,
        content: draft.content.text,
        scheduledAtUtc: when.utcIso,
        idempotencyKey,
      },
      new AbortController().signal,
    );
    if (!out.ok) return publoraFailed(ctx, draft, out);
    deps.schedules.create(draft.userId, {
      draftId: draft.id,
      postGroupId: out.value.postGroupId,
      scheduledAt: when.utcIso,
      idempotencyKey,
    });
    deps.audit.record({
      actorUserId: draft.userId,
      action: "studio_post_scheduled",
      target: draft.id,
      details: { scheduledAt: when.utcIso, platformId: publora.platformId },
    });
    return openDraft(draft);
  });

  withPublish("/linkedin/drafts/:id/reschedule", async (ctx, draft) => {
    const current = deps.schedules.current(draft.userId, draft.id);
    if (current?.status !== "scheduled")
      return render(ctx, 422, "Solo se mueve un post que sigue programado.", inQuality(draft));
    if (!confirmed(ctx)) return render(ctx, 422, "Confirma la nueva fecha y hora.", inQuality(draft));
    const form = scheduleFormOf(ctx);
    const when = validateScheduleTime(form.date, form.time, deps.clock.now());
    if (!when.ok) return render(ctx, 422, when.message, inQuality(draft));
    const publora = publoraOf(ctx, draft);
    if ("response" in publora) return publora.response;
    const out = await deps.publishing.reschedule(
      publora.key,
      current.postGroupId,
      when.utcIso,
      new AbortController().signal,
    );
    if (!out.ok) return publoraFailed(ctx, draft, out);
    deps.schedules.update(draft.userId, current.id, { scheduledAt: when.utcIso });
    deps.audit.record({
      actorUserId: draft.userId,
      action: "studio_post_rescheduled",
      target: draft.id,
      details: { scheduledAt: when.utcIso },
    });
    return openDraft(draft);
  });

  withPublish("/linkedin/drafts/:id/unschedule", async (ctx, draft) => {
    const current = deps.schedules.current(draft.userId, draft.id);
    if (current === undefined || current.status === "published")
      return render(ctx, 422, "Este borrador no tiene una programación que cancelar.", inQuality(draft));
    if (!confirmed(ctx))
      return render(ctx, 422, "Confirma que quieres cancelar la programación.", inQuality(draft));
    const publora = publoraOf(ctx, draft);
    if ("response" in publora) return publora.response;
    const out = await deps.publishing.cancel(publora.key, current.postGroupId, new AbortController().signal);
    if (!out.ok) return publoraFailed(ctx, draft, out);
    if (out.value === "already_published") {
      deps.schedules.update(draft.userId, current.id, { status: "published" });
      deps.drafts.update(draft.userId, draft.id, { status: "published" });
      return render(
        ctx,
        409,
        "Ese post ya salió en LinkedIn; para quitarlo, bórralo allá.",
        inQuality(draft),
      );
    }
    deps.schedules.update(draft.userId, current.id, { status: "cancelled" });
    deps.audit.record({
      actorUserId: draft.userId,
      action: "studio_post_unscheduled",
      target: draft.id,
      details: {},
    });
    return openDraft(draft);
  });

  // ---------- Fase 1: Estrategia, plan semanal (historia 3). Nada de esto llama a la IA ni publica. ----------

  /** Guarda el plan de la semana y crea, actualiza o quita las tarjetas que salen de él (FR-012). */
  const savePlan = (userId: string, week: string, plan: WeekPlan): void => {
    deps.weeks.save(userId, week, plan);
    const sync = syncPlanCards(plan, deps.drafts.listForWeek(userId, week), week);
    for (const input of sync.create) deps.drafts.create(userId, input);
    for (const { id, patch } of sync.update) deps.drafts.update(userId, id, patch);
    for (const id of sync.remove) deps.drafts.remove(userId, id);
  };

  router.post("/linkedin/plan", "linkedin", (ctx) => {
    const week = ctx.req.form.get("week") ?? "";
    if (!isWeekStart(week)) return render(ctx, 422, "La semana debe empezar en lunes.");
    const plan = parsePlanForm(ctx.req.form);
    if (!plan.ok) return render(ctx, 422, plan.message);
    savePlan(ctx.session.user.id, week, plan.value);
    return { status: 303, headers: { location: `/linkedin?phase=strategy&week=${week}` }, body: "" };
  });

  router.get("/linkedin/plan.md", "linkedin", (ctx) => {
    const week = ctx.req.url.searchParams.get("week") ?? "";
    const plan = isWeekStart(week) ? deps.weeks.get(ctx.session.user.id, week) : undefined;
    if (plan === undefined) return htmlResponse(404, "<p>Esa semana todavía no tiene plan.</p>");
    return {
      status: 200,
      headers: {
        "content-type": "text/markdown; charset=utf-8",
        "content-disposition": `attachment; filename="plan-${week}.md"`,
        "cache-control": "no-store",
      },
      body: exportPlanMd(week, plan),
    };
  });

  router.post("/linkedin/plan/import", "linkedin", (ctx) => {
    const form = parseMultipart(ctx.req.rawBody, ctx.req.headers.get("content-type") ?? "");
    const week = form?.fields.get("week") ?? ctx.req.form.get("week") ?? "";
    if (!isWeekStart(week)) return render(ctx, 422, "La semana debe empezar en lunes.");
    const file = form?.files.get("file");
    if (file === undefined || file.data.byteLength === 0)
      return render(ctx, 422, "Elige un archivo plan.md.");
    if (file.data.byteLength > MAX_PLAN_BYTES)
      return render(ctx, 413, "El plan.md no puede pasar de 100 KB.");
    const imported = importPlanMd(new TextDecoder().decode(file.data));
    savePlan(ctx.session.user.id, week, imported.plan);
    const posts = imported.plan.days.filter((d) => d.mode === "post").length;
    const skipped = imported.ignored.length;
    const ignored =
      skipped === 0
        ? ""
        : ` No reconocimos ${skipped === 1 ? "1 línea" : `${skipped} líneas`}: ${imported.ignored.slice(0, 3).join(" · ")}${skipped > 3 ? " …" : ""}`;
    const url = new URL(ctx.req.url);
    url.searchParams.set("phase", "strategy");
    url.searchParams.set("week", week);
    return render(
      { ...ctx, req: { ...ctx.req, url } },
      200,
      `Plan importado: ${posts} ${posts === 1 ? "día" : "días"} con post y ${imported.plan.accounts.length} cuentas.${ignored}`,
    );
  });
  // ---------- Fase 1: Estrategia, voz y Story Bank (historia 4). Solo "Siguiente pregunta" llama a la IA (💲). ----------

  const toStrategy: AppResponse = {
    status: 303,
    headers: { location: "/linkedin?phase=strategy" },
    body: "",
  };

  router.post("/linkedin/voice", "linkedin", (ctx) => {
    const voice = parseVoiceForm(ctx.req.form);
    if (!voice.ok) return render(ctx, 422, voice.message);
    deps.voices.save(ctx.session.user.id, voice.value);
    return toStrategy;
  });

  router.get("/linkedin/voice.md", "linkedin", (ctx) => {
    const voice = deps.voices.get(ctx.session.user.id);
    if (voice === undefined) return htmlResponse(404, "<p>Todavía no tienes perfil de voz.</p>");
    return {
      status: 200,
      headers: {
        "content-type": "text/markdown; charset=utf-8",
        "content-disposition": 'attachment; filename="voice.md"',
        "cache-control": "no-store",
      },
      body: exportVoiceMd(voice),
    };
  });

  router.post("/linkedin/voice/import", "linkedin", (ctx) => {
    const form = parseMultipart(ctx.req.rawBody, ctx.req.headers.get("content-type") ?? "");
    const file = form?.files.get("file");
    if (file === undefined || file.data.byteLength === 0)
      return render(ctx, 422, "Elige un archivo voice.md.");
    if (file.data.byteLength > MAX_PLAN_BYTES)
      return render(ctx, 413, "El voice.md no puede pasar de 100 KB.");
    const imported = importVoiceMd(new TextDecoder().decode(file.data));
    const voice = checkVoice(imported.voice);
    if (!voice.ok) return render(ctx, 422, voice.message);
    deps.voices.save(ctx.session.user.id, voice.value);
    const skipped = imported.ignored.length;
    const ignored =
      skipped === 0
        ? ""
        : ` No reconocimos ${skipped === 1 ? "1 línea" : `${skipped} líneas`}: ${imported.ignored.slice(0, 3).join(" · ")}${skipped > 3 ? " …" : ""}`;
    return render(ctx, 200, `Voz importada.${ignored}`);
  });

  /** La pregunta y la respuesta que venían en el formulario, para no perderlas si algo falla (FR-007). */
  const pendingFrom = (ctx: AuthedRouteContext): PendingQuestion | undefined => {
    const topic = ctx.req.form.get("topic") ?? "";
    const question = (ctx.req.form.get("question") ?? "").trim();
    if (!isStoryTopic(topic) || question === "") return undefined;
    return {
      topic,
      question: question.slice(0, 500),
      answer: (ctx.req.form.get("answer") ?? "").slice(0, 4000),
    };
  };

  router.post("/linkedin/interview", "linkedin", async (ctx) => {
    const userId = ctx.session.user.id;
    const pending = pendingFrom(ctx);
    const preferred = deps.connections.preferredAi(userId);
    const writer = preferred === undefined ? undefined : deps.writers.get(preferred.provider);
    if (preferred === undefined || writer === undefined) {
      return render(
        ctx,
        409,
        `Conecta tu llave de ${providerList()} en Conectar para usar la IA.`,
        undefined,
        pending,
      );
    }
    // Sin el consentimiento del estudio no sale nada de tus datos (FR-015a), aunque tengas el del ranking.
    if (!hasStudioConsent(deps.consents, userId, preferred.provider)) {
      return render(
        ctx,
        409,
        "Acepta el consentimiento del estudio para que la IA te entreviste.",
        undefined,
        pending,
      );
    }
    // La respuesta en curso se guarda solo si la IA responde; si falla, queda en el formulario (sin duplicarse).
    const answer =
      pending !== undefined && pending.answer.trim() !== "" ? parseStoryForm(ctx.req.form) : undefined;
    if (answer !== undefined && !answer.ok) return render(ctx, 422, answer.message, undefined, pending);
    const stories = deps.stories.list(userId);
    const recentQuestions = [
      ...(pending === undefined ? [] : [pending.question]),
      ...stories.map((s) => s.question),
    ]
      .filter((q) => q !== "")
      .slice(0, RECENT_QUESTIONS);
    const coveredTopics = [...(answer?.ok ? [answer.value.topic] : []), ...stories.map((s) => s.topic)];
    const outcome = await callWithRetries(
      (signal) =>
        writer.nextQuestion(
          preferred.credential,
          {
            language: parseLanguage(ctx.req.form.get("language")) ?? "es",
            voice: deps.voices.get(userId) ?? null,
            coveredTopics,
            recentQuestions,
          },
          signal,
        ),
      { clock: deps.clock, signal: new AbortController().signal },
    );
    if (!outcome.ok) {
      if (outcome.error === "invalid_key") deps.connections.markExpired(userId, aiTool(preferred.provider));
      return render(ctx, 503, studioErrorMessage(preferred.provider, outcome.error), undefined, pending);
    }
    if (answer?.ok) deps.stories.create(userId, answer.value);
    return render(ctx, 200, undefined, undefined, { ...outcome.value, answer: "" });
  });

  router.post("/linkedin/stories", "linkedin", (ctx) => {
    const story = parseStoryForm(ctx.req.form);
    if (!story.ok) return render(ctx, 422, story.message, undefined, pendingFrom(ctx));
    deps.stories.create(ctx.session.user.id, story.value);
    return toStrategy;
  });

  const withStory = (path: string, act: (ctx: AuthedRouteContext, id: string) => AppResponse): void => {
    router.post(path, "linkedin", (ctx) => {
      const id = ctx.params.id ?? "";
      return deps.stories.get(ctx.session.user.id, id) === undefined
        ? htmlResponse(404, "<p>No encontramos esa historia.</p>")
        : act(ctx, id);
    });
  };

  withStory("/linkedin/stories/:id", (ctx, id) => {
    const story = parseStoryForm(ctx.req.form);
    if (!story.ok) return render(ctx, 422, story.message);
    deps.stories.update(ctx.session.user.id, id, story.value);
    return toStrategy;
  });

  withStory("/linkedin/stories/:id/delete", (ctx, id) => {
    deps.stories.remove(ctx.session.user.id, id);
    return toStrategy;
  });
  // ---------- 003, historia 2: Comunidad (linkedin-community.ts). ----------
  registerCommunityRoutes(router, communityDeps, render);
  // ---------- 003, historia 3: Métricas (linkedin-metrics.ts). ----------
  registerMetricsRoutes(router, deps, render);
  // ---------- 006: Fase 0, Perfil (linkedin-profile.ts). ----------
  registerProfileRoutes(router, deps, render);
}

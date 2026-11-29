// Estudio de LinkedIn (002): la pantalla y el consentimiento propio del estudio (FR-001 a FR-003, FR-015a, FR-015b).
// Cada historia agrega aquí sus rutas. Ninguna ruta publica nada; solo las marcadas en el contrato llaman a la IA.
import type { Clock } from "../../domain/ports.js";
import type { AiProvider } from "../../domain/ranking-provider.js";
import type { Draft, DraftPatch, StudioLanguage } from "../../domain/studio/types.js";
import { isWeekStart, weekOf } from "../../domain/studio/week.js";
import { cleanMechanical } from "../../shared/humanizer/clean.js";
import { type Score, scoreText } from "../../shared/humanizer/score.js";
import type { AuditRepo } from "../../storage/repositories/audit.js";
import type { ConnectionsRepo } from "../../storage/repositories/connections.js";
import type { ConsentsRepo } from "../../storage/repositories/consents.js";
import type { StudioDraftsRepo } from "../../storage/repositories/studio-drafts.js";
import type { StudioWeeksRepo } from "../../storage/repositories/studio-weeks.js";
import { parseLanguage, parseManualStatus, parseReason, parseText } from "../../validation/studio-forms.js";
import type { AppResponse, AuthedRouteContext, Router } from "../router.js";
import { STUDIO_PHASES, type StudioPhase, studioPage } from "../views/linkedin.js";
import { QUALITY_SCRIPT, qualityPhase } from "../views/linkedin-quality.js";
import { STUDIO_CONSENT_TEXTS } from "../views/studio-consent-texts.js";
import { htmlResponse } from "./auth.js";

export interface StudioDeps {
  readonly clock: Clock;
  readonly connections: ConnectionsRepo;
  readonly consents: ConsentsRepo;
  readonly audit: AuditRepo;
  readonly weeks: StudioWeeksRepo;
  readonly drafts: StudioDraftsRepo;
}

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
  const providerOf = (userId: string): AiProvider | null =>
    deps.connections.preferredAi(userId)?.provider ?? null;

  const render = (
    ctx: AuthedRouteContext,
    status: number,
    message?: string,
    forced?: { readonly phase: StudioPhase; readonly draft: Draft },
  ): AppResponse => {
    const userId = ctx.session.user.id;
    const params = ctx.req.url.searchParams;
    const requested = params.get("phase") ?? "";
    const phase =
      forced?.phase ??
      ((STUDIO_PHASES as readonly string[]).includes(requested) ? (requested as StudioPhase) : "strategy");
    const asked = params.get("week") ?? "";
    const week = forced?.draft.weekStart ?? (isWeekStart(asked) ? asked : weekOf(deps.clock.now()));
    const draftId = forced?.draft.id ?? params.get("draft");
    const draft = draftId === null ? undefined : deps.drafts.get(userId, draftId);
    if (draftId !== null && draft === undefined) return notFound();
    const provider = providerOf(userId);
    const phaseContent = phase === "quality" ? qualityPhase(ctx.session, draft) : undefined;
    return htmlResponse(
      status,
      studioPage({
        session: ctx.session,
        phase,
        week,
        plan: deps.weeks.get(userId, week),
        drafts: deps.drafts.listForWeek(userId, week),
        provider,
        consented: provider !== null && deps.consents.active(userId, provider, "studio") !== undefined,
        ...(message === undefined ? {} : { message }),
        ...(phaseContent === undefined ? {} : { phaseContent }),
        ...(phase === "quality" ? { scripts: [QUALITY_SCRIPT] } : {}),
      }),
    );
  };

  router.get("/linkedin", "linkedin", (ctx) => render(ctx, 200));

  router.post("/linkedin/consent", "linkedin", (ctx) => {
    const userId = ctx.session.user.id;
    const provider = providerOf(userId);
    if (provider === null) {
      return htmlResponse(409, "<p>Conecta primero tu llave de Claude, ChatGPT o Gemini en Conectar.</p>");
    }
    const { version } = STUDIO_CONSENT_TEXTS[provider];
    deps.consents.grant(userId, provider, version, "studio");
    deps.audit.record({
      actorUserId: userId,
      action: "cv_consent_granted",
      target: userId,
      details: { provider, textVersion: version, purpose: "studio" },
    });
    return back("create");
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
    return back("create");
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
    const draft = deps.drafts.create(userId, {
      weekStart: week,
      dayIndex: null,
      status: "draft",
      language: language ?? "es",
      formulaId: null,
      content: { idea: "", hooks: [], chosenHook: null, text: "", unsupported: [] },
    });
    return openDraft(draft);
  });

  /** Guarda el texto y el idioma del formulario (con su nueva nota) antes de cualquier acción de Calidad. */
  const saveText = (ctx: AuthedRouteContext, draft: Draft): Draft | { readonly error: string } => {
    const raw = ctx.req.form.get("text");
    const language = parseLanguage(ctx.req.form.get("language"));
    if (raw === null && language === undefined) return draft;
    const text = raw === null ? { ok: true as const, value: draft.content.text } : parseText(raw);
    if (!text.ok) return { error: text.message };
    const { patch } = scored(text.value, language ?? draft.language);
    deps.drafts.update(draft.userId, draft.id, {
      ...patch,
      ...unapproveIfChanged(draft, text.value),
      content: { ...draft.content, text: text.value },
    });
    return deps.drafts.get(draft.userId, draft.id) ?? draft;
  };

  /** Rutas sobre un borrador propio; uno ajeno o inexistente responde 404. */
  const withDraft = (path: string, act: (ctx: AuthedRouteContext, draft: Draft) => AppResponse): void => {
    router.post(path, "linkedin", (ctx) => {
      const draft = deps.drafts.get(ctx.session.user.id, ctx.params.id ?? "");
      return draft === undefined ? notFound() : act(ctx, draft);
    });
  };

  const inQuality = (draft: Draft) => ({ phase: "quality" as const, draft });

  withDraft("/linkedin/drafts/:id", (ctx, draft) => {
    const saved = saveText(ctx, draft);
    if ("error" in saved) return render(ctx, 422, saved.error, inQuality(draft));
    return openDraft(saved);
  });

  withDraft("/linkedin/drafts/:id/clean", (ctx, draft) => {
    const saved = saveText(ctx, draft);
    if ("error" in saved) return render(ctx, 422, saved.error, inQuality(draft));
    const text = cleanMechanical(saved.content.text);
    const { patch } = scored(text, saved.language);
    deps.drafts.update(saved.userId, saved.id, {
      ...patch,
      ...unapproveIfChanged(saved, text),
      content: { ...saved.content, text },
    });
    return openDraft(saved);
  });

  withDraft("/linkedin/drafts/:id/approve", (ctx, draft) => {
    const saved = saveText(ctx, draft);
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

  withDraft("/linkedin/drafts/:id/approve-exception", (ctx, draft) => {
    const saved = saveText(ctx, draft);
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
}

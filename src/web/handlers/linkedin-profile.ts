// Fase 0 del estudio, Perfil (006, contracts/http-routes.md). Guardar y ver nunca llaman a la IA; calificar (💲) solo
// con confirm=yes, una llamada por persona a la vez y con un tope de 60 s. Si la IA falla no se guarda la reseña.
import type { Clock } from "../../domain/ports.js";
import type { AiProvider } from "../../domain/ranking-provider.js";
import { providerList } from "../../domain/ranking-provider.js";
import {
  emptyProfile,
  type ProfileInput,
  type RawProfile,
  validateProfileInput,
} from "../../domain/studio/profile-input.js";
import {
  type AiCriterionScore,
  buildReview,
  hasTextSections,
  isStale,
  type ProfileProposal,
  proposableSections,
  scoreRequestFor,
} from "../../domain/studio/profile-review.js";
import { profileHash } from "../../domain/studio/profile-rubric.js";
import {
  MAX_PROFILE_STORIES,
  type StudioOutcome,
  type StudioWriter,
} from "../../domain/studio/writer-port.js";
import { callOnce } from "../../jobs/ai-call.js";
import type { Logger } from "../../logging.js";
import type { ConnectionsRepo } from "../../storage/repositories/connections.js";
import { aiTool } from "../../storage/repositories/connections.js";
import type { ConsentsRepo } from "../../storage/repositories/consents.js";
import type { StudioProfilesRepo } from "../../storage/repositories/studio-profiles.js";
import type { StudioStoriesRepo } from "../../storage/repositories/studio-stories.js";
import type { StudioVoicesRepo } from "../../storage/repositories/studio-voices.js";
import type { AppResponse, AuthedRouteContext, Router } from "../router.js";
import type { SafeHtml } from "../views/html.js";
import { profilePhase } from "../views/linkedin-profile.js";
import { hasStudioConsent } from "./studio-consent.js";

/** Tope de una calificación (research R10): más que eso y la persona ya se fue. */
export const PROFILE_AI_TIMEOUT_MS = 60_000;

export interface ProfileDeps {
  readonly clock: Clock;
  readonly connections: ConnectionsRepo;
  readonly consents: ConsentsRepo;
  readonly profiles: StudioProfilesRepo;
  readonly voices: StudioVoicesRepo;
  readonly stories: StudioStoriesRepo;
  readonly writers: ReadonlyMap<AiProvider, StudioWriter>;
  readonly logger: Logger;
  /** Solo para pruebas. */
  readonly profileAiTimeoutMs?: number;
}

/** Lo que la ruta impone al pintar: lo escrito, aunque no se haya guardado. */
export interface ProfilePrefill {
  readonly profile: ProfileInput;
}

type Render = (
  ctx: AuthedRouteContext,
  status: number,
  message?: string,
  forced?: {
    readonly phase: "profile";
    readonly profilePrefill?: ProfilePrefill;
    readonly confirmDelete?: boolean;
  },
) => AppResponse;

const PROFILE_FIELDS = [
  "target",
  "headline",
  "about",
  "current_role",
  "featured",
  "skills",
  "url",
  "recommendations",
];

/** El formulario como lo mandó el navegador (sin validar). */
export function rawProfileFrom(form: URLSearchParams): RawProfile {
  const on = (name: string) => form.get(name) === "on";
  return {
    target: form.get("target") ?? "",
    headline: form.get("headline") ?? "",
    about: form.get("about") ?? "",
    currentRole: form.get("current_role") ?? "",
    experiences: [1, 2, 3].map((n) => form.get(`experience_${n}`) ?? ""),
    featured: form.get("featured") ?? "",
    skills: form.get("skills") ?? "",
    url: form.get("url") ?? "",
    recommendations: form.get("recommendations") ?? "",
    photo: { face: on("photo_face"), recent: on("photo_recent"), background: on("photo_background") },
    banner: { message: on("banner_message"), custom: on("banner_custom") },
  };
}

/** Lo escrito tal cual, para volver a mostrarlo cuando no se pudo guardar. */
const asTyped = (raw: RawProfile): ProfileInput => ({
  ...emptyProfile(),
  target: raw.target ?? "",
  headline: raw.headline ?? "",
  about: raw.about ?? "",
  currentRole: raw.currentRole ?? "",
  experiences: (raw.experiences ?? []).map((e) => e ?? ""),
  featured: raw.featured ?? "",
  skills: raw.skills ?? "",
  url: raw.url ?? "",
  recommendations: raw.recommendations ?? "",
  photo: {
    face: raw.photo?.face === true,
    recent: raw.photo?.recent === true,
    background: raw.photo?.background === true,
  },
  banner: { message: raw.banner?.message === true, custom: raw.banner?.custom === true },
});

/** Mensajes de la Fase 0: nombran qué pasó y siempre dicen que el perfil sigue guardado. */
export function profileErrorMessage(provider: AiProvider, error: string, timedOut: boolean): string {
  const kept = "Tu perfil sigue guardado.";
  if (timedOut) return `La IA no respondió a tiempo. Intenta otra vez. ${kept}`;
  switch (error) {
    case "invalid_key":
    case "no_credit":
      return `La IA rechazó la llave o no tiene saldo. Revisa tu conexión en Conectar. ${kept}`;
    case "invalid_output":
      return `La IA devolvió una respuesta inválida. Intenta otra vez. ${kept}`;
    case "refused":
      return `La IA se negó a trabajar con este perfil. ${kept}`;
    case "model_unavailable":
      return `Tu proveedor ya no ofrece el modelo que usa el sitio. Avisa al administrador. ${kept}`;
    default:
      return `La IA no respondió. Intenta de nuevo en unos minutos. ${kept} (${provider})`;
  }
}

export function profileContent(
  ctx: AuthedRouteContext,
  deps: ProfileDeps,
  prefill?: ProfilePrefill,
  confirmDelete = false,
): SafeHtml {
  const userId = ctx.session.user.id;
  const saved = deps.profiles.getProfile(userId);
  const review = deps.profiles.getReview(userId);
  return profilePhase({
    session: ctx.session,
    profile: prefill?.profile ?? saved ?? emptyProfile(),
    review,
    stale: review !== undefined && saved !== undefined && isStale(review.profileHash, saved),
    hasVoice: deps.voices.get(userId) !== undefined,
    nothingToPropose: ctx.req.url.searchParams.get("nothing") === "1",
    hasSaved: saved !== undefined || review !== undefined,
    confirmDelete,
  });
}

/** Lo que se ve en la barra de fases. */
export function profileIndicator(deps: ProfileDeps, userId: string): string {
  const review = deps.profiles.getReview(userId);
  if (review === undefined) return "sin calificar";
  const saved = deps.profiles.getProfile(userId);
  const stale = saved !== undefined && isStale(review.profileHash, saved);
  return `perfil ${review.total}/100${stale ? " · desactualizado" : ""}`;
}

export function registerProfileRoutes(router: Router, deps: ProfileDeps, render: Render): void {
  /** Personas con una calificación en curso: un segundo pedido no gasta otra llamada. */
  const inFlight = new Set<string>();
  const toProfile: AppResponse = { status: 303, headers: { location: "/linkedin?phase=profile" }, body: "" };
  const fail = (ctx: AuthedRouteContext, status: number, message: string, profile?: ProfileInput) =>
    render(ctx, status, message, {
      phase: "profile",
      ...(profile === undefined ? {} : { profilePrefill: { profile } }),
    });

  router.post("/linkedin/profile", "linkedin", (ctx) => {
    const raw = rawProfileFrom(ctx.req.form);
    const valid = validateProfileInput(raw);
    if (!valid.ok) return fail(ctx, 422, valid.message, asTyped(raw));
    deps.profiles.saveProfile(ctx.session.user.id, valid.value);
    return toProfile;
  });

  router.post("/linkedin/profile/score", "linkedin", async (ctx) => {
    const userId = ctx.session.user.id;
    const form = ctx.req.form;
    if (form.get("confirm") !== "yes")
      return fail(ctx, 422, "Confirma que quieres calificar con IA: usa el botón 💲 Calificar con IA.");
    // El botón manda el formulario entero: lo escrito se guarda antes de calificar.
    let profile = deps.profiles.getProfile(userId);
    if (PROFILE_FIELDS.some((name) => form.has(name))) {
      const raw = rawProfileFrom(form);
      const valid = validateProfileInput(raw);
      if (!valid.ok) return fail(ctx, 422, valid.message, asTyped(raw));
      deps.profiles.saveProfile(userId, valid.value);
      profile = valid.value;
    }
    if (profile === undefined || profile.target === "")
      return fail(ctx, 422, "Escribe el puesto o tema que buscas para poder calificar tu perfil.");

    // Sin secciones de texto no hay nada que mandar: se califica solo por reglas, sin IA ni costo.
    if (!hasTextSections(profile)) {
      const { criteria, total } = buildReview(profile, null);
      deps.profiles.saveReview(userId, {
        profileHash: profileHash(profile),
        total,
        provider: "rules",
        criteria,
      });
      return toProfile;
    }

    const preferred = deps.connections.preferredAi(userId);
    const writer = preferred === undefined ? undefined : deps.writers.get(preferred.provider);
    if (preferred === undefined || writer === undefined)
      return fail(ctx, 409, `Conecta tu llave de ${providerList()} en Conectar para calificar con IA.`);
    if (!hasStudioConsent(deps.consents, userId, preferred.provider))
      return fail(ctx, 409, "Acepta el consentimiento del estudio para que la IA califique tu perfil.");
    if (inFlight.has(userId))
      return fail(ctx, 409, "Ya se está calificando tu perfil. Espera a que termine.");

    inFlight.add(userId);
    const started = performance.now();
    let answered = false;
    try {
      const outcome = await callOnce(
        async (signal): Promise<StudioOutcome<{ readonly criteria: readonly AiCriterionScore[] }>> => {
          try {
            return await writer.scoreProfile(preferred.credential, scoreRequestFor(profile), signal);
          } finally {
            answered = true;
          }
        },
        {
          clock: deps.clock,
          signal: new AbortController().signal,
          timeoutMs: deps.profileAiTimeoutMs ?? PROFILE_AI_TIMEOUT_MS,
        },
      );
      if (!outcome.ok) {
        if (outcome.error === "invalid_key") deps.connections.markExpired(userId, aiTool(preferred.provider));
        const timedOut = !answered && outcome.error === "unavailable";
        return fail(ctx, 503, profileErrorMessage(preferred.provider, outcome.error, timedOut));
      }
      const { criteria, total } = buildReview(profile, outcome.value.criteria);
      deps.profiles.saveReview(userId, {
        profileHash: profileHash(profile),
        total,
        provider: preferred.provider,
        criteria,
      });
      deps.logger.info("studio.profile.score", {
        provider: preferred.provider,
        total,
        ms: Math.round(performance.now() - started),
      });
      return toProfile;
    } finally {
      inFlight.delete(userId);
    }
  });

  router.post("/linkedin/profile/propose", "linkedin", async (ctx) => {
    const userId = ctx.session.user.id;
    if (ctx.req.form.get("confirm") !== "yes")
      return fail(ctx, 422, "Confirma que quieres proponer cambios: usa el botón 💲 Proponer cambios.");
    const profile = deps.profiles.getProfile(userId);
    const review = deps.profiles.getReview(userId);
    if (profile === undefined || review === undefined || isStale(review.profileHash, profile))
      return fail(ctx, 409, "Vuelve a calificar primero: tu perfil cambió o aún no lo calificas.");
    const sections = proposableSections(profile, review.criteria);
    if (sections.length === 0)
      return { status: 303, headers: { location: "/linkedin?phase=profile&nothing=1" }, body: "" };

    const preferred = deps.connections.preferredAi(userId);
    const writer = preferred === undefined ? undefined : deps.writers.get(preferred.provider);
    if (preferred === undefined || writer === undefined)
      return fail(
        ctx,
        409,
        `Conecta tu llave de ${providerList()} en Conectar para proponer cambios con IA.`,
      );
    if (!hasStudioConsent(deps.consents, userId, preferred.provider))
      return fail(ctx, 409, "Acepta el consentimiento del estudio para que la IA te proponga cambios.");
    if (inFlight.has(userId))
      return fail(ctx, 409, "Ya se está trabajando en tu perfil. Espera a que termine.");

    inFlight.add(userId);
    const started = performance.now();
    let answered = false;
    try {
      const request = {
        target: profile.target,
        sections,
        voice: deps.voices.get(userId) ?? null,
        stories: deps.stories.list(userId).slice(0, MAX_PROFILE_STORIES),
      };
      const outcome = await callOnce(
        async (signal): Promise<StudioOutcome<{ readonly proposals: readonly ProfileProposal[] }>> => {
          try {
            return await writer.proposeProfile(preferred.credential, request, signal);
          } finally {
            answered = true;
          }
        },
        {
          clock: deps.clock,
          signal: new AbortController().signal,
          timeoutMs: deps.profileAiTimeoutMs ?? PROFILE_AI_TIMEOUT_MS,
        },
      );
      if (!outcome.ok) {
        if (outcome.error === "invalid_key") deps.connections.markExpired(userId, aiTool(preferred.provider));
        const timedOut = !answered && outcome.error === "unavailable";
        return fail(ctx, 503, profileErrorMessage(preferred.provider, outcome.error, timedOut));
      }
      deps.profiles.saveProposals(userId, outcome.value.proposals);
      deps.logger.info("studio.profile.propose", {
        provider: preferred.provider,
        ms: Math.round(performance.now() - started),
      });
      return toProfile;
    } finally {
      inFlight.delete(userId);
    }
  });

  // Borrar el perfil pegado, su reseña y sus propuestas. Nunca llama a la IA.
  router.post("/linkedin/profile/delete", "linkedin", (ctx) => {
    if (ctx.req.form.get("confirm") !== "yes")
      return render(ctx, 200, undefined, { phase: "profile", confirmDelete: true });
    deps.profiles.deleteAll(ctx.session.user.id);
    return toProfile;
  });
}

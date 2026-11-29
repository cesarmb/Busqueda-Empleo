// Estudio de LinkedIn (002): la pantalla y el consentimiento propio del estudio (FR-001 a FR-003, FR-015a, FR-015b).
// Cada historia agrega aquí sus rutas. Ninguna ruta publica nada; solo las marcadas en el contrato llaman a la IA.
import type { Clock } from "../../domain/ports.js";
import type { AiProvider } from "../../domain/ranking-provider.js";
import { isWeekStart, weekOf } from "../../domain/studio/week.js";
import type { AuditRepo } from "../../storage/repositories/audit.js";
import type { ConnectionsRepo } from "../../storage/repositories/connections.js";
import type { ConsentsRepo } from "../../storage/repositories/consents.js";
import type { StudioDraftsRepo } from "../../storage/repositories/studio-drafts.js";
import type { StudioWeeksRepo } from "../../storage/repositories/studio-weeks.js";
import type { AppResponse, AuthedRouteContext, Router } from "../router.js";
import { STUDIO_PHASES, type StudioPhase, studioPage } from "../views/linkedin.js";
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

export function registerLinkedinRoutes(router: Router, deps: StudioDeps): void {
  const providerOf = (userId: string): AiProvider | null =>
    deps.connections.preferredAi(userId)?.provider ?? null;

  const render = (ctx: AuthedRouteContext, status: number, message?: string): AppResponse => {
    const userId = ctx.session.user.id;
    const params = ctx.req.url.searchParams;
    const requested = params.get("phase") ?? "";
    const phase = (STUDIO_PHASES as readonly string[]).includes(requested)
      ? (requested as StudioPhase)
      : "strategy";
    const asked = params.get("week") ?? "";
    const week = isWeekStart(asked) ? asked : weekOf(deps.clock.now());
    const draftId = params.get("draft");
    if (draftId !== null && deps.drafts.get(userId, draftId) === undefined) return notFound();
    const provider = providerOf(userId);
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
}

import { estimateApifyCost } from "../../domain/apify-cost.js";
import { mexicoToday } from "../../domain/dates.js";
import { validateFilters } from "../../domain/filters.js";
import type { Clock } from "../../domain/ports.js";
import type { AiProvider } from "../../domain/ranking-provider.js";
import { canStartAnother } from "../../domain/search-job.js";
import { tableOrder } from "../../export/columns.js";
import type { ExportRecord } from "../../storage/repositories/exports.js";
import type { PortalsRepo } from "../../storage/repositories/portals.js";
import type { SearchesRepo } from "../../storage/repositories/searches.js";
import type { VacanciesRepo } from "../../storage/repositories/vacancies.js";
import type { AppResponse, AuthedRouteContext, Router } from "../router.js";
import type { SafeHtml } from "../views/html.js";
import {
  confirmCostPage,
  type FormValues,
  noPortalsMessage,
  type RankingPanel,
  searchDetailPage,
  searchPage,
  tooManyMessage,
} from "../views/search.js";
import { htmlResponse } from "./auth.js";

export type { RankingPanel } from "../views/search.js";

export const PAGE_SIZE = 50;
const HISTORY_DAYS = 30;
const DAY_MS = 86_400_000;

export interface SearchQueuePort {
  kick(): void;
  cancel(jobId: string): boolean;
}

export function registerSearchRoutes(
  router: Router,
  deps: {
    readonly searches: SearchesRepo;
    readonly vacancies: VacanciesRepo;
    readonly portals: PortalsRepo;
    readonly queue: SearchQueuePort;
    readonly clock: Clock;
    /** Proveedor con el que se rankearía una búsqueda nueva del usuario; null si falta CV, llave o consentimiento. */
    readonly rankingFor?: (userId: string) => AiProvider | null;
    /** Recalcula el ranking en segundo plano. */
    readonly rerank?: (jobId: string, options: { readonly resume: boolean }) => Promise<unknown>;
    /** Estado del CV, del proveedor preferido y del consentimiento para el panel de ranking. */
    readonly rankingPanel?: (userId: string) => RankingPanel;
    /** Exportaciones hechas de una búsqueda, para mostrar los enlaces a las hojas creadas. */
    readonly exportsFor?: (jobId: string) => readonly ExportRecord[];
    /** Si el usuario tiene Apify conectado; sin él, OCC, LinkedIn e Indeed no gastan nada. */
    readonly apifyConnected?: (userId: string) => boolean;
  },
): void {
  const history = (userId: string) =>
    deps.searches.listForUser(
      userId,
      new Date(deps.clock.now().getTime() - HISTORY_DAYS * DAY_MS).toISOString(),
    );

  const panelFor = (userId: string): RankingPanel | undefined => deps.rankingPanel?.(userId);

  const formPage = (
    ctx: AuthedRouteContext,
    status: number,
    error: SafeHtml | string,
    values: FormValues,
  ) => {
    const userId = ctx.session.user.id;
    return htmlResponse(
      status,
      searchPage({ session: ctx.session, history: history(userId), values, error, panel: panelFor(userId) }),
    );
  };

  const notFound = (): AppResponse => htmlResponse(404, "<p>No encontramos esa búsqueda.</p>");

  router.get("/search", "search", (ctx) => {
    const userId = ctx.session.user.id;
    return htmlResponse(
      200,
      searchPage({ session: ctx.session, history: history(userId), panel: panelFor(userId) }),
    );
  });

  router.post("/search", "search", (ctx) => {
    const form = ctx.req.form;
    const values: FormValues = {
      topics: form.get("topics") ?? "",
      windowDays: form.get("windowDays") ?? "",
      modalities: form.getAll("modalities"),
      location: form.get("location") ?? "",
      salaryFloor: form.get("salaryFloor") ?? "",
    };
    const filters = validateFilters(values);
    if (!filters.ok) return formPage(ctx, 422, filters.error, values);

    const userId = ctx.session.user.id;
    const portals = deps.portals.selectionFor(userId).filter((p) => deps.portals.isActive(p));
    if (portals.length === 0) return formPage(ctx, 422, noPortalsMessage(), values);

    if (!canStartAnother(deps.searches.countActive(userId))) {
      const active = history(userId).filter((j) => j.status === "queued" || j.status === "running");
      return formPage(ctx, 409, tooManyMessage(active), values);
    }

    if (deps.apifyConnected?.(userId) === true && form.get("confirmCost") !== "1") {
      const cost = estimateApifyCost(portals, filters.value);
      if (cost.needsConfirmation) {
        return htmlResponse(
          200,
          confirmCostPage({ session: ctx.session, values, items: cost.items, usd: cost.usd }),
        );
      }
    }

    const rankingProvider = deps.rankingFor?.(userId) ?? null;
    const job = deps.searches.create({
      userId,
      filters: filters.value,
      portals,
      withRanking: rankingProvider !== null,
      rankingProvider,
    });
    deps.queue.kick();
    return { status: 303, headers: { location: `/search/${job.id}` }, body: "" };
  });

  router.get("/search/:id", "search", (ctx) => {
    const job = deps.searches.getForUser(ctx.params.id ?? "", ctx.session.user.id);
    if (job === undefined) return notFound();
    const today = mexicoToday(deps.clock.now());
    const all = deps.vacancies.all(job.id);
    const sorted = tableOrder(job.rankingStatus, all, today);
    const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    const requested = Number.parseInt(ctx.req.url.searchParams.get("page") ?? "1", 10);
    const pageNumber = Math.min(pages, Math.max(1, Number.isNaN(requested) ? 1 : requested));
    const rows = sorted.slice((pageNumber - 1) * PAGE_SIZE, pageNumber * PAGE_SIZE);
    return htmlResponse(
      200,
      searchDetailPage({
        session: ctx.session,
        job,
        exports: deps.exportsFor?.(job.id) ?? [],
        rows,
        page: pageNumber,
        pageSize: PAGE_SIZE,
        total: sorted.length,
        scored: deps.vacancies.countScored(job.id),
      }),
    );
  });

  router.get("/search/:id/progress", "search", (ctx) => {
    const job = deps.searches.getForUser(ctx.params.id ?? "", ctx.session.user.id);
    if (job === undefined) return notFound();
    return {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      body: JSON.stringify({
        status: job.status,
        portals: job.progress,
        rankingStatus: job.rankingStatus,
        results: deps.vacancies.count(job.id),
        ranking: { scored: deps.vacancies.countScored(job.id), startedAt: job.rankingStartedAt },
      }),
    };
  });

  // Recalcula un ranking fallido si siguen vigentes el CV, la llave y el consentimiento (FR-017f).
  router.post("/search/:id/rerank", "search", (ctx) => {
    const job = deps.searches.getForUser(ctx.params.id ?? "", ctx.session.user.id);
    if (job === undefined) return notFound();
    const provider = deps.rankingFor?.(job.userId) ?? null;
    const finished = job.status === "done" || job.status === "done_with_failures";
    if (!finished || provider === null || deps.rerank === undefined || job.rankingStatus === "pending") {
      return htmlResponse(
        409,
        "<p>No se puede recalcular el ranking: revisa que tengas CV, un proveedor de IA conectado en Conectar y tu consentimiento vigente.</p>",
      );
    }
    // Un ranking que falló con este mismo proveedor se reanuda; si no, se recalcula todo.
    const resume = job.rankingStatus === "failed" && job.rankingProvider === provider;
    deps.searches.setRanking(job.id, "pending", provider, null);
    void deps.rerank(job.id, { resume }).catch(() => {
      deps.searches.setRanking(job.id, "failed", provider, "No se pudo recalcular el ranking.");
    });
    return { status: 303, headers: { location: `/search/${job.id}` }, body: "" };
  });

  router.post("/search/:id/cancel", "search", (ctx) => {
    const job = deps.searches.getForUser(ctx.params.id ?? "", ctx.session.user.id);
    if (job === undefined) return notFound();
    deps.queue.cancel(job.id);
    return { status: 303, headers: { location: `/search/${job.id}` }, body: "" };
  });
}

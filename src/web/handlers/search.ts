import { mexicoToday } from "../../domain/dates.js";
import { validateFilters } from "../../domain/filters.js";
import { sortByRecency, sortByScore } from "../../domain/ordering.js";
import type { Clock } from "../../domain/ports.js";
import { canStartAnother } from "../../domain/search-job.js";
import type { PortalsRepo } from "../../storage/repositories/portals.js";
import type { SearchesRepo } from "../../storage/repositories/searches.js";
import type { VacanciesRepo } from "../../storage/repositories/vacancies.js";
import type { AppResponse, AuthedRouteContext, Router } from "../router.js";
import type { SafeHtml } from "../views/html.js";
import {
  type FormValues,
  noPortalsMessage,
  searchDetailPage,
  searchPage,
  tooManyMessage,
} from "../views/search.js";
import { htmlResponse } from "./auth.js";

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
  },
): void {
  const history = (userId: string) =>
    deps.searches.listForUser(
      userId,
      new Date(deps.clock.now().getTime() - HISTORY_DAYS * DAY_MS).toISOString(),
    );

  const formPage = (ctx: AuthedRouteContext, status: number, error: SafeHtml | string, values: FormValues) =>
    htmlResponse(
      status,
      searchPage({ session: ctx.session, history: history(ctx.session.user.id), values, error }),
    );

  const notFound = (): AppResponse => htmlResponse(404, "<p>No encontramos esa búsqueda.</p>");

  router.get("/search", "search", (ctx) =>
    htmlResponse(200, searchPage({ session: ctx.session, history: history(ctx.session.user.id) })),
  );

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

    const job = deps.searches.create({ userId, filters: filters.value, portals, withRanking: false });
    deps.queue.kick();
    return { status: 303, headers: { location: `/search/${job.id}` }, body: "" };
  });

  router.get("/search/:id", "search", (ctx) => {
    const job = deps.searches.getForUser(ctx.params.id ?? "", ctx.session.user.id);
    if (job === undefined) return notFound();
    const today = mexicoToday(deps.clock.now());
    const all = deps.vacancies.all(job.id);
    const sorted = job.rankingStatus === "done" ? sortByScore(all, today) : sortByRecency(all, today);
    const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    const requested = Number.parseInt(ctx.req.url.searchParams.get("page") ?? "1", 10);
    const pageNumber = Math.min(pages, Math.max(1, Number.isNaN(requested) ? 1 : requested));
    const rows = sorted.slice((pageNumber - 1) * PAGE_SIZE, pageNumber * PAGE_SIZE);
    return htmlResponse(
      200,
      searchDetailPage({
        session: ctx.session,
        job,
        rows,
        page: pageNumber,
        pageSize: PAGE_SIZE,
        total: sorted.length,
      }),
    );
  });

  router.get("/search/:id/progress", "search", (ctx) => {
    const job = deps.searches.getForUser(ctx.params.id ?? "", ctx.session.user.id);
    if (job === undefined) return notFound();
    return {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      body: JSON.stringify({ status: job.status, portals: job.progress, rankingStatus: job.rankingStatus }),
    };
  });

  router.post("/search/:id/cancel", "search", (ctx) => {
    const job = deps.searches.getForUser(ctx.params.id ?? "", ctx.session.user.id);
    if (job === undefined) return notFound();
    deps.queue.cancel(job.id);
    return { status: 303, headers: { location: `/search/${job.id}` }, body: "" };
  });
}

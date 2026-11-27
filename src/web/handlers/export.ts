// Exportación a Excel y a Google Sheets (FR-018 a FR-021): siempre la búsqueda completa, en el orden de la tabla.
import { mexicoToday } from "../../domain/dates.js";
import type { Clock } from "../../domain/ports.js";
import { type Cell, exportHeaders, exportRows, tableOrder } from "../../export/columns.js";
import { type SheetsExport, sheetTitle } from "../../export/sheets-export.js";
import { buildXlsx, xlsxFileName } from "../../export/xlsx.js";
import type { ExportsRepo } from "../../storage/repositories/exports.js";
import type { SearchesRepo, SearchJob } from "../../storage/repositories/searches.js";
import type { VacanciesRepo } from "../../storage/repositories/vacancies.js";
import type { AppResponse, Router } from "../router.js";
import { html } from "../views/html.js";
import { htmlResponse } from "./auth.js";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function registerExportRoutes(
  router: Router,
  deps: {
    readonly searches: SearchesRepo;
    readonly vacancies: VacanciesRepo;
    readonly exports: ExportsRepo;
    readonly clock: Clock;
    /** Token de actualización de Google Sheets del usuario, si está conectado. */
    readonly sheetsTokenFor: (userId: string) => string | undefined;
    readonly exportSheets: (
      refreshToken: string,
      input: {
        readonly title: string;
        readonly headers: readonly string[];
        readonly rows: readonly (readonly Cell[])[];
      },
    ) => Promise<SheetsExport>;
    readonly markSheetsExpired: (userId: string) => void;
  },
): void {
  const notFound = (): AppResponse => htmlResponse(404, "<p>No encontramos esa búsqueda.</p>");
  const message = (status: number, job: SearchJob, text: string, connect: boolean): AppResponse =>
    htmlResponse(
      status,
      html`<p>${text}</p>
      ${connect ? html`<p><a href="/connect">Ir a Conectar</a></p>` : ""}
      <p><a href="/search/${job.id}">Volver a los resultados</a></p>`,
    );

  function table(job: SearchJob) {
    const ranked = job.rankingStatus === "done";
    const ordered = tableOrder(job.rankingStatus, deps.vacancies.all(job.id), mexicoToday(deps.clock.now()));
    return { headers: exportHeaders(ranked), rows: exportRows(ordered, ranked) };
  }

  router.get("/search/:id/export.xlsx", "search", (ctx) => {
    const job = deps.searches.getForUser(ctx.params.id ?? "", ctx.session.user.id);
    if (job === undefined) return notFound();
    const { headers, rows } = table(job);
    if (rows.length === 0)
      return message(409, job, "Esta búsqueda no tiene resultados para exportar.", false);
    deps.exports.record(job.id, job.userId, "xlsx", null);
    return {
      status: 200,
      headers: {
        "content-type": XLSX_TYPE,
        "content-disposition": `attachment; filename="${xlsxFileName(job.filters.topics, mexicoToday(deps.clock.now()))}"`,
      },
      body: buildXlsx(headers, rows),
    };
  });

  router.post("/search/:id/export/sheets", "search", async (ctx) => {
    const job = deps.searches.getForUser(ctx.params.id ?? "", ctx.session.user.id);
    if (job === undefined) return notFound();
    const { headers, rows } = table(job);
    if (rows.length === 0)
      return message(409, job, "Esta búsqueda no tiene resultados para exportar.", false);
    const refreshToken = deps.sheetsTokenFor(job.userId);
    if (refreshToken === undefined) {
      return message(412, job, "Para exportar a Google Sheets, conéctalo primero en Conectar.", true);
    }
    const result = await deps.exportSheets(refreshToken, {
      title: sheetTitle(job.filters.topics, deps.clock.now()),
      headers,
      rows,
    });
    if (!result.ok) {
      if (result.error === "expired") {
        deps.markSheetsExpired(job.userId);
        return message(
          409,
          job,
          "Google rechazó la conexión. Vuelve a conectar Google Sheets en Conectar.",
          true,
        );
      }
      return message(502, job, "Google Sheets no respondió. Intenta de nuevo en unos minutos.", false);
    }
    deps.exports.record(job.id, job.userId, "google_sheets", result.url);
    return { status: 303, headers: { location: `/search/${job.id}` }, body: "" };
  });
}

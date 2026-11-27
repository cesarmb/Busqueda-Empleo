import type { SearchFilters } from "../../domain/filters.js";
import type { SearchStatus } from "../../domain/search-job.js";
import type { PortalId } from "../../domain/vacancy.js";
import type { SearchJob } from "../../storage/repositories/searches.js";
import type { StoredVacancy } from "../../storage/repositories/vacancies.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";
import { page } from "./layout.js";

export const PORTAL_NAMES: Readonly<Record<PortalId, string>> = {
  occ: "OCC",
  hireline: "Hireline",
  indeed: "Indeed",
  michael_page: "Michael Page",
  computrabajo: "Computrabajo",
  linkedin: "LinkedIn",
};

const STATUS_LABELS: Readonly<Record<SearchStatus, string>> = {
  queued: "En espera",
  running: "En curso",
  done: "Terminada",
  done_with_failures: "Terminada con fallas",
  cancelled: "Cancelada",
  failed: "Fallida",
};

const MODALITY_LABELS = { onsite: "Presencial", hybrid: "Híbrido", remote: "Remoto" } as const;

const PROGRESS_SCRIPT = "/static/js/search-progress.js";

export interface FormValues {
  readonly topics: string;
  readonly windowDays: string;
  readonly modalities: readonly string[];
  readonly location: string;
  readonly salaryFloor: string;
}

const DEFAULT_VALUES: FormValues = {
  topics: "",
  windowDays: "30",
  modalities: ["onsite", "hybrid", "remote"],
  location: "Ciudad de México",
  salaryFloor: "",
};

function describeFilters(f: SearchFilters): string {
  const modalities = f.modalities.map((m) => MODALITY_LABELS[m]).join(", ");
  const floor = f.salaryFloor === null ? "" : ` · desde $${f.salaryFloor.toLocaleString("es-MX")}`;
  return `${f.topics.join(", ")} · ${f.windowDays} días · ${modalities} · ${f.location}${floor}`;
}

function resultCount(job: SearchJob): number {
  return job.progress.reduce((sum, p) => sum + p.count, 0);
}

function searchForm(session: SessionContext, values: FormValues): SafeHtml {
  const windows = ["1", "7", "15", "30"];
  return html`<form method="post" action="/search" class="search-form">
  <input type="hidden" name="_csrf" value="${session.csrfToken}">
  <label>Temas (hasta 5, separados por coma)
    <input name="topics" required maxlength="220" value="${values.topics}" placeholder="java, IA">
  </label>
  <label>Publicadas en los últimos
    <select name="windowDays">
      ${windows.map((w) => html`<option value="${w}" ${w === values.windowDays ? "selected" : ""}>${w} ${w === "1" ? "día" : "días"}</option>`)}
    </select>
  </label>
  <fieldset><legend>Modalidad</legend>
    ${(["onsite", "hybrid", "remote"] as const).map(
      (m) =>
        html`<label><input type="checkbox" name="modalities" value="${m}" ${values.modalities.includes(m) ? "checked" : ""}> ${MODALITY_LABELS[m]}</label>`,
    )}
  </fieldset>
  <label>Ubicación (presencial e híbrido)
    <input name="location" value="${values.location}">
  </label>
  <label>Sueldo mensual mínimo (MXN, opcional)
    <input name="salaryFloor" inputmode="numeric" value="${values.salaryFloor}">
  </label>
  <button type="submit">Buscar</button>
</form>`;
}

function historyTable(jobs: readonly SearchJob[]): SafeHtml {
  if (jobs.length === 0) return html`<p>Aún no tienes búsquedas en los últimos 30 días.</p>`;
  return html`<table class="history">
  <thead><tr><th>Fecha</th><th>Filtros</th><th>Portales</th><th>Estado</th><th>Resultados</th></tr></thead>
  <tbody>
    ${jobs.map(
      (j) => html`<tr>
      <td><a href="/search/${j.id}">${j.createdAt.slice(0, 16).replace("T", " ")}</a></td>
      <td>${describeFilters(j.filters)}</td>
      <td>${j.portals.map((p) => PORTAL_NAMES[p]).join(", ")}</td>
      <td>${STATUS_LABELS[j.status]}</td>
      <td>${resultCount(j)}</td>
    </tr>`,
    )}
  </tbody>
</table>`;
}

export function searchPage(input: {
  readonly session: SessionContext;
  readonly history: readonly SearchJob[];
  readonly values?: FormValues;
  readonly error?: SafeHtml | string;
}): SafeHtml {
  return page(
    "Buscar",
    input.session,
    html`<h1>Buscar vacantes</h1>
    ${input.error === undefined ? "" : html`<p class="alert" role="alert">${input.error}</p>`}
    ${searchForm(input.session, input.values ?? DEFAULT_VALUES)}
    <h2>Búsquedas recientes</h2>
    ${historyTable(input.history)}`,
  );
}

export function noPortalsMessage(): SafeHtml {
  return html`Elige al menos un portal en <a href="/portals">Portales</a> antes de buscar.`;
}

export function tooManyMessage(active: readonly SearchJob[]): SafeHtml {
  return html`Ya tienes 2 búsquedas en curso; espera a que termine alguna o cancélala:
    ${active.map((j) => html` <a href="/search/${j.id}">${describeFilters(j.filters)}</a>`)}`;
}

function progressList(job: SearchJob): SafeHtml {
  return html`<ul class="progress" id="search-progress" data-progress-url="/search/${job.id}/progress">
  ${job.progress.map(
    (p) => html`<li data-portal="${p.id}"><strong>${PORTAL_NAMES[p.id]}</strong>:
      <span class="state">${portalStateText(p.state, p.count, p.error)}</span></li>`,
  )}
</ul>`;
}

export function portalStateText(state: string, count: number, error?: string): string {
  switch (state) {
    case "pending":
      return "en espera";
    case "running":
      return `buscando… ${count} encontradas`;
    case "ok":
      return `listo, ${count} vacantes`;
    default:
      return `falló: ${error ?? "error desconocido"}`;
  }
}

function resultsTable(rows: readonly StoredVacancy[], ranked: boolean): SafeHtml {
  return html`<table class="results">
  <thead><tr>
    ${ranked ? html`<th>Ranking</th><th>Puntaje</th>` : ""}
    <th>Puesto</th><th>Empresa</th><th>Link</th><th>Modalidad</th><th>Ubicación</th><th>Sueldo</th>
    <th>Publicada</th><th>Tema</th><th>Idioma</th><th>Portal</th>
    ${ranked ? html`<th>Por qué</th>` : ""}
  </tr></thead>
  <tbody>
    ${rows.map(
      (v) => html`<tr class="result">
      ${ranked ? html`<td>${v.rank ?? ""}</td><td>${v.score ?? ""}</td>` : ""}
      <td>${v.title}</td><td>${v.company}</td>
      <td><a href="${v.link}" rel="noopener noreferrer" target="_blank">Ver vacante</a></td>
      <td>${v.modality}</td><td>${v.location}</td><td>${v.salary ?? "Sueldo no publicado"}</td>
      <td>${v.publishedOn}</td><td>${v.topic}</td><td>${v.english}</td>
      <td>${v.portals.map((p) => PORTAL_NAMES[p]).join(" / ")}</td>
      ${ranked ? html`<td>${v.why ?? ""}</td>` : ""}
    </tr>`,
    )}
  </tbody>
</table>`;
}

function pager(jobId: string, pageNumber: number, pageSize: number, total: number): SafeHtml {
  const first = (pageNumber - 1) * pageSize + 1;
  const last = Math.min(total, pageNumber * pageSize);
  const pages = Math.ceil(total / pageSize);
  return html`<nav class="pager" aria-label="Páginas de resultados">
  ${pageNumber > 1 ? html`<a href="/search/${jobId}?page=${pageNumber - 1}">← Anterior</a>` : ""}
  <span>${first}–${last} de ${total}</span>
  ${pageNumber < pages ? html`<a href="/search/${jobId}?page=${pageNumber + 1}">Siguiente →</a>` : ""}
</nav>`;
}

export function searchDetailPage(input: {
  readonly session: SessionContext;
  readonly job: SearchJob;
  readonly rows: readonly StoredVacancy[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}): SafeHtml {
  const { job, total } = input;
  const active = job.status === "queued" || job.status === "running";
  const failed = job.progress.filter((p) => p.state === "failed");
  const ranked = job.rankingStatus === "done";
  return page(
    "Resultados",
    input.session,
    html`<p><a href="/search">← Volver a Buscar</a></p>
    <h1>Búsqueda: ${describeFilters(job.filters)}</h1>
    <p>Estado: <strong id="search-status">${STATUS_LABELS[job.status]}</strong></p>
    ${progressList(job)}
    ${
      active
        ? html`<form method="post" action="/search/${job.id}/cancel">
        <input type="hidden" name="_csrf" value="${input.session.csrfToken}">
        <button type="submit">Cancelar búsqueda</button></form>`
        : ""
    }
    ${
      failed.length === 0 || active
        ? ""
        : html`<p class="alert" role="status">No respondieron: ${failed.map(
            (p) => html`<span>${PORTAL_NAMES[p.id]} (${p.error ?? "error desconocido"}) </span>`,
          )}. Se muestran los resultados de los demás portales.</p>`
    }
    ${job.rankingError === null ? "" : html`<p class="alert">${job.rankingError}</p>`}
    ${
      total === 0
        ? active
          ? html`<p>Buscando… los resultados aparecerán aquí.</p>`
          : html`<p class="empty">Búsqueda sin resultados. Prueba ampliar los filtros: más días, otra modalidad,
            otra ubicación o un tema más general.</p>`
        : html`${pager(job.id, input.page, input.pageSize, total)}
          ${resultsTable(input.rows, ranked)}
          ${pager(job.id, input.page, input.pageSize, total)}`
    }`,
    active ? [PROGRESS_SCRIPT] : [],
  );
}

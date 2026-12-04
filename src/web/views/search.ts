import { mexicoClock, mexicoDateTime } from "../../domain/dates.js";
import type { SearchFilters } from "../../domain/filters.js";
import { AI_PROVIDER_NAMES, type AiProvider, providerList } from "../../domain/ranking-provider.js";
import type { SearchStatus } from "../../domain/search-job.js";
import type { PortalId } from "../../domain/vacancy.js";
import type { CvInfo } from "../../storage/repositories/cvs.js";
import type { ExportRecord } from "../../storage/repositories/exports.js";
import type { SearchJob } from "../../storage/repositories/searches.js";
import type { StoredVacancy } from "../../storage/repositories/vacancies.js";
import type { SessionContext } from "../router.js";
import { CONSENT_TEXTS } from "./consent-texts.js";
import { html, type SafeHtml } from "./html.js";
import { page } from "./layout.js";

export const PORTAL_NAMES: Readonly<Record<PortalId, string>> = {
  occ: "OCC",
  hireline: "Hireline",
  indeed: "Indeed",
  michael_page: "Michael Page",
  computrabajo: "Computrabajo",
  linkedin: "LinkedIn",
  google_jobs: "Google Empleos",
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

const PROGRESS_SCRIPT = "/static/js/client/search-progress.js";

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
      <td><a href="/search/${j.id}">${mexicoDateTime(new Date(j.createdAt))}</a></td>
      <td>${describeFilters(j.filters)}</td>
      <td>${j.portals.map((p) => PORTAL_NAMES[p]).join(", ")}</td>
      <td>${STATUS_LABELS[j.status]}</td>
      <td>${resultCount(j)}</td>
    </tr>`,
    )}
  </tbody>
</table>`;
}

/** Lo que necesita el panel de ranking: CV, proveedor preferido conectado y consentimiento para él. */
export interface RankingPanel {
  readonly cv: CvInfo | undefined;
  readonly provider: AiProvider | null;
  readonly consented: boolean;
}

function hiddenCsrf(session: SessionContext): SafeHtml {
  return html`<input type="hidden" name="_csrf" value="${session.csrfToken}">`;
}

function rankingPanel(session: SessionContext, panel: RankingPanel): SafeHtml {
  const cv =
    panel.cv === undefined
      ? html`<form method="post" action="/cv" enctype="multipart/form-data">
      ${hiddenCsrf(session)}
      <label>Tu CV en PDF (hasta 5 MB) <input type="file" name="cv" accept="application/pdf" required></label>
      <button type="submit">Subir CV</button></form>`
      : html`<p>CV: <strong>${panel.cv.fileName}</strong> (subido el ${panel.cv.uploadedAt.slice(0, 10)}).</p>
      <form method="post" action="/cv/delete">${hiddenCsrf(session)}<button type="submit">Borrar mi CV</button></form>`;

  let provider: SafeHtml;
  if (panel.provider === null) {
    provider = html`<p>Para rankear, conecta tu llave de ${providerList()} en <a href="/connect">Conectar</a>.</p>`;
  } else if (!panel.consented) {
    const consent = CONSENT_TEXTS[panel.provider];
    provider = html`<form method="post" action="/cv/consent" class="consent">
      ${hiddenCsrf(session)}<input type="hidden" name="provider" value="${panel.provider}">
      <p><strong>Consentimiento para ${AI_PROVIDER_NAMES[panel.provider]}</strong></p>
      <p>${consent.text}</p>
      <button type="submit">Doy mi consentimiento</button></form>`;
  } else {
    provider = html`<form method="post" action="/cv/consent/revoke">
      ${hiddenCsrf(session)}<input type="hidden" name="provider" value="${panel.provider}">
      <p>Consentimiento vigente para ${AI_PROVIDER_NAMES[panel.provider]}.</p>
      <button type="submit">Retirar mi consentimiento</button></form>`;
  }

  const ready = panel.cv !== undefined && panel.provider !== null && panel.consented;
  return html`<section class="ranking-panel"><h2>Ranking con tu CV (opcional)</h2>
    ${cv}${provider}
    <p>${
      ready && panel.provider !== null
        ? `Tus búsquedas nuevas se rankearán con ${AI_PROVIDER_NAMES[panel.provider]}.`
        : "Sin CV, proveedor y consentimiento, los resultados se muestran sin ranking."
    }</p></section>`;
}

export function searchPage(input: {
  readonly session: SessionContext;
  readonly history: readonly SearchJob[];
  readonly values?: FormValues;
  readonly error?: SafeHtml | string;
  readonly panel?: RankingPanel | undefined;
}): SafeHtml {
  return page(
    "Buscar",
    input.session,
    html`<h1>Buscar vacantes</h1>
    ${input.error === undefined ? "" : html`<p class="alert" role="alert">${input.error}</p>`}
    ${searchForm(input.session, input.values ?? DEFAULT_VALUES)}
    ${input.panel === undefined ? "" : rankingPanel(input.session, input.panel)}
    <h2>Búsquedas recientes</h2>
    ${historyTable(input.history)}`,
    { current: "search" },
  );
}

/** Caso límite del spec: la búsqueda pediría muchas vacantes a Apify con la cuenta del usuario. */
export function confirmCostPage(input: {
  readonly session: SessionContext;
  readonly values: FormValues;
  readonly items: number;
  readonly usd: number;
}): SafeHtml {
  const v = input.values;
  const hidden = (name: string, value: string) => html`<input type="hidden" name="${name}" value="${value}">`;
  return page(
    "Confirmar búsqueda",
    input.session,
    html`<h1>Confirma la búsqueda</h1>
    <p class="alert" role="alert">Esta búsqueda pediría unas <strong>${input.items} vacantes</strong> a Apify
    con tu cuenta (OCC, LinkedIn e Indeed), con un costo aproximado de <strong>US$${input.usd.toFixed(2)}</strong>.</p>
    <form method="post" action="/search">
      ${hiddenCsrf(input.session)}
      ${hidden("topics", v.topics)}${hidden("windowDays", v.windowDays)}
      ${v.modalities.map((m) => hidden("modalities", m))}
      ${hidden("location", v.location)}${hidden("salaryFloor", v.salaryFloor)}
      ${hidden("confirmCost", "1")}
      <button type="submit">Sí, buscar</button> <a href="/search">Cambiar los filtros</a>
    </form>`,
    { current: "search" },
  );
}

export function noPortalsMessage(): SafeHtml {
  return html`Elige al menos un portal en <a href="/portals">Portales</a> antes de buscar.`;
}

export function tooManyMessage(active: readonly SearchJob[]): SafeHtml {
  return html`Ya tienes 2 búsquedas en curso; espera a que termine alguna o cancélala:
    ${active.map((j) => html` <a href="/search/${j.id}">${describeFilters(j.filters)}</a>`)}`;
}

/** Consola de avance: una línea por portal, en el orden en que terminaron, con la hora de México. */
/** Mismo texto que pinta el navegador (`rankingCountText` en src/client/search-progress-model.ts). */
export function rankingCountText(scored: number, total: number): string {
  return total === 1 ? `${scored} de 1 vacante calificada` : `${scored} de ${total} vacantes calificadas`;
}

/**
 * Panel mientras la IA califica: punto que late, barra con el avance real (lotes ya guardados), contador y
 * reloj desde que empezó. El navegador los actualiza; al terminar, la página se recarga como antes.
 */
function rankingWorkPanel(job: SearchJob, scored: number, total: number): SafeHtml {
  const provider = job.rankingProvider;
  const name =
    provider !== null && provider in AI_PROVIDER_NAMES ? AI_PROVIDER_NAMES[provider as AiProvider] : "la IA";
  return html`<section class="ai-work" id="ranking-progress" aria-labelledby="ranking-title">
    <div class="ai-work-head">
      <span class="ai-pulse" aria-hidden="true"></span>
      <h2 id="ranking-title">Analizando con ${name}</h2>
      <span class="ai-elapsed" id="ranking-elapsed" data-started-at="${job.rankingStartedAt ?? ""}" aria-hidden="true"></span>
    </div>
    <div class="ai-track"><progress class="ai-bar" id="ranking-bar" value="${scored}" max="${Math.max(total, 1)}" aria-labelledby="ranking-title"></progress></div>
    <p class="ai-line"><span>Calculando el ranking con tu CV<span class="ai-dots" aria-hidden="true"></span></span>
      <span id="ranking-count" aria-live="polite">${rankingCountText(scored, total)}</span></p>
  </section>`;
}

function progressList(job: SearchJob, shownResults: number): SafeHtml {
  const at = (iso: string | undefined) => (iso === undefined ? "" : mexicoClock(new Date(iso)));
  const lines = [...job.progress].sort((a, b) =>
    (a.finishedAt ?? "9999").localeCompare(b.finishedAt ?? "9999"),
  );
  return html`<ol class="console" id="search-progress" data-progress-url="/search/${job.id}/progress"
  data-shown-results="${shownResults}">
  <li><span class="time">${at(job.createdAt)}</span> <span class="who">búsqueda</span>
    <span class="state">inicio · ${job.progress.length} portales</span></li>
  ${lines.map(
    (p) => html`<li data-portal="${p.id}"><span class="time">${at(p.finishedAt)}</span>
      <span class="who">${PORTAL_NAMES[p.id]}</span>
      <span class="state">${portalStateText(p.state, p.count, p.error)}</span>
      <span class="portal-bar ${p.state}" role="img" aria-label="${portalBarLabel(p.state)}"></span></li>`,
  )}
</ol>`;
}

/** Mismo texto que lee el navegador (`portalBarLabel` en src/client/search-progress-model.ts). */
export function portalBarLabel(state: string): string {
  switch (state) {
    case "pending":
      return "en espera";
    case "running":
      return "buscando";
    case "ok":
      return "terminado";
    default:
      return "falló";
  }
}

/**
 * Avance general mientras buscan los portales: punto que late, barra de portales terminados (listos o con falla),
 * vacantes encontradas y reloj desde que empezó. El navegador los actualiza.
 */
function searchWorkPanel(job: SearchJob): SafeHtml {
  const total = job.progress.length;
  const done = job.progress.filter((p) => p.state === "ok" || p.state === "failed").length;
  return html`<section class="search-work" id="search-work" aria-labelledby="search-work-title">
    <div class="ai-work-head">
      <span class="ai-pulse" aria-hidden="true"></span>
      <h2 id="search-work-title">Buscando en ${total} portales</h2>
      <span class="ai-elapsed" id="search-elapsed" data-started-at="${job.createdAt}" aria-hidden="true"></span>
    </div>
    <div class="ai-track"><progress class="ai-bar" id="search-bar" value="${done}" max="${Math.max(total, 1)}" aria-labelledby="search-work-title"></progress></div>
    <p class="ai-line"><span><strong id="search-done">${done} de ${total}</strong> portales terminados</span>
      <span><span id="search-found">${resultCount(job)}</span> vacantes encontradas hasta ahora</span></p>
  </section>`;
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

/** 005: "Google Empleos · vía JobLeads"; los demás portales, como siempre. */
function portalsText(v: StoredVacancy): string {
  return v.portals
    .map((p) => (p === "google_jobs" && v.via ? `${PORTAL_NAMES[p]} · vía ${v.via}` : PORTAL_NAMES[p]))
    .join(" / ");
}

/** 005 FR-011: el respaldo de búsqueda en Google junto al puesto, o la marca si el enlace ya es esa búsqueda. */
function titleExtras(v: StoredVacancy): SafeHtml | string {
  if (v.fallbackLink)
    return html` <a class="fallback" href="${v.fallbackLink}" rel="noopener noreferrer" target="_blank">buscar en Google<span class="visually-hidden"> (se abre en otra pestaña)</span></a>`;
  if (v.portals.includes("google_jobs") && v.link.startsWith("https://www.google.com/search?"))
    return html` <span class="tag">buscar en Google</span>`;
  return "";
}

function resultsTable(rows: readonly StoredVacancy[], ranked: boolean): SafeHtml {
  return html`<table class="results">
  <thead><tr>
    ${ranked ? html`<th class="rank">Ranking</th><th class="score">Puntaje</th>` : ""}
    <th>Puesto</th><th>Empresa</th><th>Modalidad</th><th>Ubicación</th><th>Sueldo</th>
    <th>Publicada</th><th>Tema</th><th>Idioma</th><th>Portal</th>
    ${ranked ? html`<th>Por qué</th>` : ""}
  </tr></thead>
  <tbody>
    ${rows.map(
      (v) => html`<tr class="result">
      ${ranked ? html`<td class="rank">${v.rank ?? ""}</td><td class="score">${v.score ?? ""}</td>` : ""}
      <td class="title"><a href="${v.link}" rel="noopener noreferrer" target="_blank">${v.title}<span class="visually-hidden"> (se abre en otra pestaña)</span></a>${titleExtras(v)}</td>
      <td>${v.company}</td>
      <td>${v.modality}</td><td>${v.location}</td><td>${v.salary ?? "Sueldo no publicado"}</td>
      <td class="num">${v.publishedOn}</td><td>${v.topic}</td><td>${v.english}</td>
      <td>${portalsText(v)}</td>
      ${ranked ? html`<td class="why">${v.why ?? ""}</td>` : ""}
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

/** FR-018 a FR-021: botones de exportar (deshabilitados sin resultados) y enlaces a las hojas creadas. */
function exportBar(
  session: SessionContext,
  job: SearchJob,
  total: number,
  exports: readonly ExportRecord[],
): SafeHtml {
  const sheets = exports.filter((e) => e.kind === "google_sheets" && e.sheetUrl !== null);
  const disabled = total === 0;
  return html`<section class="export-bar">
    ${
      disabled
        ? html`<button type="button" disabled>Descargar Excel</button>`
        : html`<a class="button" href="/search/${job.id}/export.xlsx">Descargar Excel</a>`
    }
    <form method="post" action="/search/${job.id}/export/sheets">
      <input type="hidden" name="_csrf" value="${session.csrfToken}">
      <button type="submit" ${disabled ? "disabled" : ""}>Exportar a Google Sheets</button>
    </form>
    ${
      sheets.length === 0
        ? ""
        : html`<ul class="exported">${sheets.map(
            (
              e,
            ) => html`<li><a href="${e.sheetUrl ?? ""}" target="_blank" rel="noopener noreferrer">Hoja exportada el
              ${mexicoDateTime(new Date(e.createdAt))}</a></li>`,
          )}</ul>`
    }
  </section>`;
}

export function searchDetailPage(input: {
  readonly session: SessionContext;
  readonly job: SearchJob;
  readonly rows: readonly StoredVacancy[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly exports?: readonly ExportRecord[];
  /** Vacantes que ya tienen puntaje, para el panel del ranking mientras se calcula. */
  readonly scored?: number;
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
    ${progressList(job, total)}
    ${active ? html`<p id="new-results" hidden><a href="/search/${job.id}" id="new-results-text">Mostrar resultados nuevos</a></p>` : ""}
    ${active ? searchWorkPanel(job) : ""}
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
    ${job.rankingStatus === "pending" && !active ? rankingWorkPanel(job, input.scored ?? 0, total) : ""}
    ${
      job.rankingStatus === "failed"
        ? html`<div class="alert"><p>${job.rankingError ?? "No se pudo calcular el ranking."}</p>
        <form method="post" action="/search/${job.id}/rerank">
          <input type="hidden" name="_csrf" value="${input.session.csrfToken}">
          <button type="submit">Recalcular ranking</button></form></div>`
        : ""
    }
    ${active ? "" : exportBar(input.session, job, total, input.exports ?? [])}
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
    { scripts: active || job.rankingStatus === "pending" ? [PROGRESS_SCRIPT] : [], current: "search" },
  );
}

// Google Empleos vía el actor `crw/google-jobs-scraper` de Apify con el token del usuario (005). Trae las vacantes de
// JobLeads, cuyo sitio bloquea toda lectura automática, y de otras bolsas que reúne Google. Elegido en la prueba del
// 2026-12-03 frente a `epctex` (falló) y `orgupdate` (sin título ni empresa). El sitio nunca habla con jobleads.com ni
// con google.com: quien consulta es el actor, con la cuenta de Apify del usuario (research R1 y R2).
import { mexicoToday, parsePublished } from "../../domain/dates.js";
import type { VacancyModality } from "../../domain/vacancy.js";
import { APIFY_ITEMS_PER_RUN, isCdmx, searchWithApify, text } from "./apify-common.js";
import type { PortalAdapter, PortalQuery, RawVacancy } from "./types.js";

export const GOOGLE_JOBS_ACTOR = "crw/google-jobs-scraper";

/**
 * Tope de cada corrida: en la prueba real del 2026-12-04 la de Ciudad de México tardó 13 s y la remota se colgó 2.5 min
 * sin traer nada; sin tope, la búsqueda entera se rendía a los 150 s y perdía también las vacantes de la ciudad.
 */
export const GOOGLE_JOBS_RUN_TIMEOUT_SECS = 60;

const GOOGLE = "https://www.google.com";

/** El actor solo filtra por semana, dos semanas o mes: el rango más chico que cubre la ventana (research R3). */
function datePosted(windowDays: PortalQuery["windowDays"]): string {
  if (windowDays <= 7) return "week";
  if (windowDays <= 15) return "week2";
  return "month";
}

/** Búsqueda de la vacante en Google Empleos: el respaldo cuando el enlace de la bolsa falta o vence (FR-011). */
export function googleSearchLink(title: string, company: string): string {
  return `${GOOGLE}/search?ibp=htl;jobs&q=${encodeURIComponent(`${title} ${company}`.trim())}`;
}

/** "a través de JobLeads" → "JobLeads"; vacío → null. */
function cleanVia(raw: unknown): string | null {
  const via = text(raw)
    .replace(/^\s*(a trav[eé]s de|v[ií]a)\s+/i, "")
    .trim();
  return via === "" ? null : via;
}

/** El enlace de postulación de su bolsa (o el primero), absoluto en google.com; null si no trae ninguno. */
function applyLinkOf(item: Record<string, unknown>, via: string | null): string | null {
  const links = Array.isArray(item.applyLink)
    ? item.applyLink.filter((l): l is Record<string, unknown> => typeof l === "object" && l !== null)
    : [];
  const usable = links.filter((l) => text(l.link).startsWith("/") || text(l.link).startsWith("https://"));
  const own =
    via === null ? undefined : usable.find((l) => text(l.title).toLowerCase().includes(via.toLowerCase()));
  const chosen = text((own ?? usable[0])?.link);
  if (chosen === "") return null;
  return chosen.startsWith("/") ? `${GOOGLE}${chosen}` : chosen;
}

/** Google Empleos no trae modalidad: se deduce del título y la descripción, como en LinkedIn. */
function modalityOf(title: string, description: string, remoteRun: boolean): VacancyModality {
  const t = `${title}\n${description}`.toLowerCase();
  if (/h[ií]brid|hybrid/.test(t)) return "Híbrido";
  if (/\bremot[eo]\b|remote|home office|100 ?% remoto/.test(t)) return "Remoto";
  if (/presencial|on-?site/.test(t)) return "Presencial";
  return remoteRun ? "Remoto" : "No especifica";
}

/**
 * La corrida remota ya busca solo en México (`gl: "mx"`, `location: "México"`): "Cualquier lugar" o "Anywhere" se
 * guardan como "México" para que el filtro de remotos en México no las descarte (US2, escenario 4).
 */
function locationOf(location: string, remoteRun: boolean): string {
  if (remoteRun && /^s*(cualquier lugar|anywhere|remoto|remote)?s*$/i.test(location)) return "México";
  return location;
}

function toVacancy(item: Record<string, unknown>, remoteRun: boolean, today: string): RawVacancy | null {
  const title = text(item.title).trim();
  if (title === "") return null;
  const company = text(item.companyName).trim() || "Empresa no indicada";
  const description = text(item.description);
  const meta =
    typeof item.metadata === "object" && item.metadata !== null
      ? (item.metadata as Record<string, unknown>)
      : {};
  const salary = text(meta.salary).trim();
  const published = parsePublished(text(meta.postedAt), today);
  const via = cleanVia(item.via);
  const search = googleSearchLink(title, company);
  const apply = applyLinkOf(item, via);
  return {
    title,
    company,
    link: apply ?? search,
    location: locationOf(text(item.location), remoteRun),
    modality: modalityOf(title, description, remoteRun),
    salary: salary === "" ? null : salary,
    publishedOn: published?.publishedOn ?? "Hace ~1 mes",
    publishedApprox: published?.approx ?? true,
    description: description === "" ? null : description,
    applicants: null,
    via,
    fallbackLink: apply === null ? null : search,
  };
}

export const googleJobsAdapter: PortalAdapter = {
  id: "google_jobs",
  search: (query, ctx) => {
    const today = mexicoToday(ctx.clock.now());
    return searchWithApify(
      query,
      ctx,
      GOOGLE_JOBS_ACTOR,
      (plan) => ({
        keyword: plan.remote ? `${query.topic} remoto` : query.topic,
        location: plan.remote
          ? "México"
          : isCdmx(query.location)
            ? "Ciudad de México, México"
            : `${query.location}, México`,
        maxResults: APIFY_ITEMS_PER_RUN,
        gl: "mx",
        hl: "es",
        datePosted: datePosted(query.windowDays),
        fetchJobDetails: false,
      }),
      (item, plan) => toVacancy(item, plan.remote, today),
      GOOGLE_JOBS_RUN_TIMEOUT_SECS,
    );
  },
};

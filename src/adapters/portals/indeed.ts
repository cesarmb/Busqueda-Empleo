// Indeed México vía el actor `valig/indeed-jobs-scraper` de Apify con el token del usuario
// (elegido el 2026-11-27; ver tests/fixtures/indeed/README.md).
import type { VacancyModality } from "../../domain/vacancy.js";
import { APIFY_ITEMS_PER_RUN, isCdmx, searchWithApify, text } from "./apify-common.js";
import type { PortalAdapter, PortalQuery, RawVacancy } from "./types.js";

export const INDEED_ACTOR = "valig/indeed-jobs-scraper";

/** El actor solo filtra 1, 3, 7 o 14 días; 30 días va sin filtro y la ventana la aplica el dominio. */
function datePosted(windowDays: PortalQuery["windowDays"]): string {
  if (windowDays === 1) return "1";
  if (windowDays === 7) return "7";
  if (windowDays === 15) return "14";
  return "";
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function modalityOf(attributes: Record<string, unknown>, title: string, remoteRun: boolean): VacancyModality {
  const t = `${Object.values(attributes).join(" ")} ${title}`.toLowerCase();
  if (/h[ií]brid|hybrid/.test(t)) return "Híbrido";
  if (/remot/.test(t)) return "Remoto";
  return remoteRun ? "Remoto" : "No especifica";
}

const UNITS: Readonly<Record<string, string>> = {
  MONTH: "mensual",
  YEAR: "por año",
  WEEK: "semanal",
  HOUR: "por hora",
  DAY: "por día",
};

function salaryOf(value: unknown): string | null {
  const s = record(value);
  const min = typeof s.min === "number" ? s.min : null;
  const max = typeof s.max === "number" ? s.max : null;
  if (min === null && max === null) return null;
  const amount = (n: number) => `$${n.toLocaleString("en-US")}`;
  const range =
    min !== null && max !== null && min !== max ? `${amount(min)} - ${amount(max)}` : amount(max ?? min ?? 0);
  const unit = UNITS[text(s.unitOfWork)] ?? "";
  return [range, text(s.currencyCode) || "MXN", unit].filter((p) => p !== "").join(" ");
}

function toVacancy(item: Record<string, unknown>, remoteRun: boolean): RawVacancy | null {
  const title = text(item.title).trim();
  const link = text(item.url);
  if (title === "" || !link.startsWith("https://")) return null;
  const description = text(record(item.description).text);
  const location = record(item.location);
  const posted = text(item.datePublished).slice(0, 10);
  const exact = /^\d{4}-\d{2}-\d{2}$/.test(posted);
  return {
    title,
    company: text(record(item.employer).name).trim() || "Empresa no indicada",
    link,
    location: text(location.city) || text(location.countryName) || "México",
    modality: modalityOf(record(item.attributes), title, remoteRun),
    salary: salaryOf(item.baseSalary),
    publishedOn: exact ? posted : "Hace ~1 mes",
    publishedApprox: !exact,
    description: description === "" ? null : description,
    applicants: null,
  };
}

export const indeedAdapter: PortalAdapter = {
  id: "indeed",
  search: (query, ctx) =>
    searchWithApify(
      query,
      ctx,
      INDEED_ACTOR,
      (plan) => ({
        country: "mx",
        title: query.topic,
        location: plan.remote ? "remote" : isCdmx(query.location) ? "Ciudad de México" : query.location,
        limit: APIFY_ITEMS_PER_RUN,
        datePosted: datePosted(query.windowDays),
      }),
      (item, plan) => toVacancy(item, plan.remote),
    ),
};

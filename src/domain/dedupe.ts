import { normalizeText } from "./text.js";
import type { PortalId, Vacancy } from "./vacancy.js";

const TITLE_NOISE =
  /\b(sr|ssr|senior|semi senior|semisenior|jr|junior|hibrido|hibrida|remoto|remota|presencial|cdmx|ciudad de mexico|mexico|home office)\b/g;
const COMPANY_NOISE =
  /\b(s\.?\s?a\.?(\s?p\.?\s?i\.?)?(\s?de\s?c\.?\s?v\.?)?|s\.?\s?de\s?r\.?\s?l\.?(\s?de\s?c\.?\s?v\.?)?|sapi|inc|llc|ltd|gmbh)\b\.?/g;

function clean(text: string, noise: RegExp): string {
  return normalizeText(text)
    .replace(noise, " ")
    .replace(/[^a-z0-9#+.]+/g, " ")
    .replace(/(^|\s)\.+|\.+(\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Empresa + puesto normalizados (data-model.md, vacancies.dedupe_key). */
export function dedupeKey(company: string, title: string): string {
  return `${clean(company, COMPANY_NOISE)}|${clean(title, TITLE_NOISE)}`;
}

function richness(v: Vacancy): number {
  return (
    (v.description !== null ? 4 : 0) +
    (v.applicants !== null ? 1 : 0) +
    (v.salary !== null ? 1 : 0) +
    (v.publishedApprox ? 0 : 1) +
    (v.english !== "No verificado" && v.english !== "No especifica" ? 1 : 0)
  );
}

function combine(a: Vacancy, b: Vacancy): Vacancy {
  const [best, other] = richness(b) > richness(a) ? [b, a] : [a, b];
  const portals: PortalId[] = [...a.portals];
  for (const p of b.portals) if (!portals.includes(p)) portals.push(p);
  return {
    ...best,
    salary: best.salary ?? other.salary,
    applicants: best.applicants ?? other.applicants,
    description: best.description ?? other.description,
    via: a.via ?? b.via ?? null,
    fallbackLink: a.fallbackLink ?? b.fallbackLink ?? null,
    portals,
  };
}

/** FR-015: una sola fila por empresa + puesto, con la versión de más datos y todos los portales. */
export function mergeDuplicates(vacancies: readonly Vacancy[]): Vacancy[] {
  const byKey = new Map<string, Vacancy>();
  for (const v of vacancies) {
    const key = dedupeKey(v.company, v.title);
    const existing = byKey.get(key);
    byKey.set(key, existing === undefined ? v : combine(existing, v));
  }
  return [...byKey.values()];
}

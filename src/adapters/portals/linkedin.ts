// LinkedIn vía el actor `curious_coder/linkedin-jobs-scraper` de Apify con el token del usuario: lee el listado
// público sin iniciar sesión; el sitio nunca usa la cuenta de LinkedIn del usuario.
import type { VacancyModality } from "../../domain/vacancy.js";
import { APIFY_ITEMS_PER_RUN, isCdmx, runApifyActor, runPlans, text } from "./apify-common.js";
import { failed, topicMatches } from "./common.js";
import type { PortalAdapter, PortalQuery, RawVacancy } from "./types.js";

export const LINKEDIN_ACTOR = "curious_coder/linkedin-jobs-scraper";

function datePosted(windowDays: PortalQuery["windowDays"]): string {
  if (windowDays === 1) return "past24Hours";
  if (windowDays === 7) return "pastWeek";
  return "pastMonth";
}

/** LinkedIn no trae modalidad: se deduce del título y la descripción. */
function modalityOf(title: string, description: string, remoteRun: boolean): VacancyModality {
  const t = `${title}\n${description}`.toLowerCase();
  if (/h[ií]brid|hybrid/.test(t)) return "Híbrido";
  if (/\bremot[eo]\b|remote work|home office|anywhere in mexico/.test(t)) return "Remoto";
  return remoteRun ? "Remoto" : "No especifica";
}

function toVacancy(item: Record<string, unknown>, remoteRun: boolean): RawVacancy | null {
  const title = text(item.title).trim();
  const link = text(item.link).split("?")[0] ?? "";
  if (title === "" || !link.startsWith("https://")) return null;
  const description = text(item.descriptionText);
  const posted = text(item.postedAt).slice(0, 10);
  const applicants = Number(text(item.applicantsCount));
  const salary = text(item.salary).trim();
  return {
    title,
    company: text(item.companyName).trim() || "Empresa no indicada",
    link,
    location: text(item.location),
    modality: modalityOf(title, description, remoteRun),
    salary: salary === "" ? null : salary,
    publishedOn: /^\d{4}-\d{2}-\d{2}$/.test(posted) ? posted : "Hace ~1 mes",
    publishedApprox: !/^\d{4}-\d{2}-\d{2}$/.test(posted),
    description: description === "" ? null : description,
    applicants: Number.isInteger(applicants) ? applicants : null,
  };
}

export const linkedinAdapter: PortalAdapter = {
  id: "linkedin",
  async search(query, ctx) {
    const byLink = new Map<string, RawVacancy>();
    for (const plan of runPlans(query)) {
      const run = await runApifyActor(ctx, LINKEDIN_ACTOR, {
        keywords: plan.remote ? `${query.topic} remote` : query.topic,
        location: plan.remote
          ? "Mexico"
          : isCdmx(query.location)
            ? "Mexico City, Mexico"
            : `${query.location}, Mexico`,
        datePosted: datePosted(query.windowDays),
        limitPerSource: APIFY_ITEMS_PER_RUN,
        scrapeCompany: false,
      });
      if (!run.ok) {
        if (byLink.size === 0 || run.outcome.ok) return run.outcome;
        return failed(run.outcome.error, [...byLink.values()]);
      }
      const mapped = run.items.map((item) => toVacancy(item, plan.remote));
      if (run.items.length > 0 && mapped.every((v) => v === null)) return failed({ kind: "changed" }, []);
      for (const v of mapped) {
        if (
          v !== null &&
          !byLink.has(v.link) &&
          topicMatches(query.topic, `${v.title}\n${v.description ?? ""}`)
        ) {
          byLink.set(v.link, v);
        }
      }
      ctx.onProgress(byLink.size);
    }
    return { ok: true, vacancies: [...byLink.values()] };
  },
};

// OCC vía el actor `corvuslab/occ-mundial-jobs-scraper` de Apify con el token del usuario (T104a). Elegido en
// la prueba del 2026-11-27 frente a `unfenced-group/occ-com-mx-scraper`: las mismas vacantes, en 36 s contra
// 179 s, con el sueldo ya separado y la modalidad normalizada. El sitio no evita bloqueos por su cuenta: quien
// consulta OCC es el actor, con la cuenta de Apify del usuario.
import type { VacancyModality } from "../../domain/vacancy.js";
import { APIFY_ITEMS_PER_RUN, runApifyActor, runPlans, text } from "./apify-common.js";
import { failed, topicMatches } from "./common.js";
import type { PortalAdapter, RawVacancy } from "./types.js";

export const OCC_ACTOR = "corvuslab/occ-mundial-jobs-scraper";

const MODALITIES: Readonly<Record<string, VacancyModality>> = {
  presencial: "Presencial",
  híbrido: "Híbrido",
  hibrido: "Híbrido",
  "home office": "Remoto",
  remoto: "Remoto",
};

function modalityOf(item: Record<string, unknown>): VacancyModality {
  if (item.remote === true) return "Remoto";
  return MODALITIES[text(item.workModality).trim().toLowerCase()] ?? "No especifica";
}

function toVacancy(item: Record<string, unknown>): RawVacancy | null {
  const title = text(item.title).trim();
  const link = text(item.url);
  if (title === "" || !link.startsWith("https://www.occ.com.mx/")) return null;
  const posted = text(item.datePosted);
  const exact = /^\d{4}-\d{2}-\d{2}$/.test(posted);
  const salary = item.salaryShown === true ? text(item.salaryText).trim() : "";
  const description = text(item.description);
  return {
    title,
    company: text(item.company).trim() || "Empresa no indicada",
    link,
    location: text(item.location),
    modality: modalityOf(item),
    salary: salary === "" ? null : salary,
    publishedOn: exact ? posted : "Hace ~1 mes",
    publishedApprox: !exact,
    description: description === "" ? null : description,
    applicants: null,
  };
}

export const occApifyAdapter: PortalAdapter = {
  id: "occ",
  async search(query, ctx) {
    const byLink = new Map<string, RawVacancy>();
    for (const plan of runPlans(query)) {
      // El actor no filtra por modalidad: lo remoto se busca como "home office" en todo México.
      const run = await runApifyActor(ctx, OCC_ACTOR, {
        query: plan.remote ? `${query.topic} home office` : query.topic,
        location: plan.remote ? "" : query.location,
        maxResults: APIFY_ITEMS_PER_RUN,
        descriptionFormat: "text",
        compact: false,
      });
      if (!run.ok) {
        if (byLink.size === 0 || run.outcome.ok) return run.outcome;
        return failed(run.outcome.error, [...byLink.values()]);
      }
      const mapped = run.items.map(toVacancy);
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

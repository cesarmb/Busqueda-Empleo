import { parse } from "node-html-parser";
import { mexicoToday, parsePublished } from "../../domain/dates.js";
import { normalizeText } from "../../domain/text.js";
import type { VacancyModality } from "../../domain/vacancy.js";
import { failed, getHtml, slugify } from "./common.js";
import { occApifyAdapter } from "./occ-apify.js";
import type { PortalAdapter, PortalQuery, RawVacancy } from "./types.js";

// T049: OCC entrega las tarjetas en el HTML sin JavaScript; no se usa navegador (FR-024a).
const BASE = "https://www.occ.com.mx/empleos";
const MAX_PAGES = 3;
const TM: Readonly<Record<number, number>> = { 1: 1, 7: 7, 15: 14, 30: 30 };

function locationSlug(location: string): string {
  const n = normalizeText(location);
  return n === "cdmx" || n.includes("ciudad de mexico") ? "ciudad-de-mexico" : slugify(location);
}

function listingUrls(q: PortalQuery): Array<{ readonly url: string; readonly modality: VacancyModality }> {
  const kw = slugify(q.topic);
  const tm = TM[q.windowDays] ?? 30;
  const loc = locationSlug(q.location);
  const urls: Array<{ url: string; modality: VacancyModality }> = [];
  if (q.modalities.includes("onsite")) {
    urls.push({ url: `${BASE}/de-${kw}/en-${loc}/tipo-en-oficina/?tm=${tm}`, modality: "Presencial" });
  }
  if (q.modalities.includes("hybrid")) {
    urls.push({ url: `${BASE}/de-${kw}/en-${loc}/tipo-home-office-mixto/?tm=${tm}`, modality: "Híbrido" });
  }
  if (q.modalities.includes("remote")) {
    urls.push({ url: `${BASE}/de-${kw}/tipo-home-office-remoto/?tm=${tm}`, modality: "Remoto" });
  }
  return urls;
}

function readCards(html: string, modality: VacancyModality, today: string): RawVacancy[] {
  const out: RawVacancy[] = [];
  for (const card of parse(html).querySelectorAll('[id^="jobcard-"]')) {
    const id = card.getAttribute("id")?.replace("jobcard-", "") ?? "";
    const title = card.querySelector(".vacancy-card__title")?.text.trim() ?? "";
    const spans = card.querySelectorAll(".vacancy-card__location span");
    const published = parsePublished(spans[1]?.text ?? "", today);
    if (id === "" || title === "" || published === null) continue;
    const salary = card.querySelector(".vacancy-card__salary")?.text.replace(/\s+/g, " ").trim() ?? "";
    out.push({
      title,
      company: card.querySelector(".vacancy-card__company-text")?.text.trim() || "Empresa no indicada",
      link: `https://www.occ.com.mx/empleo/oferta/${id}/`,
      location: spans[0]?.text.trim() ?? "",
      modality,
      salary: salary === "" || /no mostrado/i.test(salary) ? null : salary,
      publishedOn: published.publishedOn,
      publishedApprox: published.approx,
      description: null,
      applicants: null,
    });
  }
  return out;
}

/** Lectura directa de occ.com.mx con el cliente honesto; hoy suele toparse con la verificación de Cloudflare. */
export const occDirectAdapter: PortalAdapter = {
  id: "occ",
  async search(query, ctx) {
    const today = mexicoToday(ctx.clock.now());
    const byLink = new Map<string, RawVacancy>();

    for (const { url, modality } of listingUrls(query)) {
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const res = await getHtml(ctx, `${url}&page=${page}`);
        if (!res.ok) {
          // Ante bloqueo se detiene todo: no se insiste ni se intenta pasar la verificación.
          if (res.error.kind === "blocked" || byLink.size === 0)
            return failed(res.error, [...byLink.values()]);
          break;
        }
        const found = readCards(res.html, modality, today);
        if (found.length === 0) {
          const title = parse(res.html).querySelector("title")?.text ?? "";
          if (page === 1 && !/bolsa de trabajo/i.test(title))
            return failed({ kind: "changed" }, [...byLink.values()]);
          break;
        }
        for (const v of found) if (!byLink.has(v.link)) byLink.set(v.link, v);
        ctx.onProgress(byLink.size);
      }
    }
    return { ok: true, vacancies: [...byLink.values()] };
  },
};

/**
 * OCC se lee con el actor de Apify cuando el usuario tiene Apify conectado (T104a); sin conexión queda la lectura
 * directa como respaldo, que se detiene ante la verificación anti-bots sin intentar pasarla.
 */
export const occAdapter: PortalAdapter = {
  id: "occ",
  search(query, ctx) {
    const viaApify = (ctx.connection?.apifyToken ?? "") !== "";
    return (viaApify ? occApifyAdapter : occDirectAdapter).search(query, ctx);
  },
};

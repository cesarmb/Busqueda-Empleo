import { type HTMLElement, parse } from "node-html-parser";
import { mexicoToday, parsePublished } from "../../domain/dates.js";
import { normalizeText } from "../../domain/text.js";
import type { VacancyModality } from "../../domain/vacancy.js";
import { failed, findJobPosting, getHtml, htmlToText, slugify, str } from "./common.js";
import type { PortalAdapter, PortalQuery, RawVacancy } from "./types.js";

const BASE = "https://mx.computrabajo.com";
const MAX_PAGES = 3;
const MAX_DETAILS = 40;
const LISTING_TITLE = /ofertas de trabajo|trabajos de/i;
/** Aviso de la página sin resultados, que no trae el <h1> del listado (visto el 2026-12-03). */
const NO_OFFERS = /no hay ofertas para el empleo que buscas/i;

function locationSlug(location: string): string {
  const n = normalizeText(location);
  return n === "cdmx" || n.includes("ciudad de mexico") ? "ciudad-de-mexico" : slugify(location);
}

function listingUrls(q: PortalQuery): string[] {
  const kw = slugify(q.topic);
  const urls: string[] = [];
  if (q.modalities.includes("onsite") || q.modalities.includes("hybrid")) {
    urls.push(`${BASE}/trabajo-de-${kw}-en-${locationSlug(q.location)}?pubdate=${q.windowDays}`);
  }
  if (q.modalities.includes("remote"))
    urls.push(`${BASE}/trabajo-de-${kw}-en-remoto?pubdate=${q.windowDays}`);
  return urls;
}

function textNear(card: HTMLElement, iconClass: string): string {
  return card.querySelector(`.${iconClass}`)?.parentNode?.text.replace(/\s+/g, " ").trim() ?? "";
}

function modalityOf(card: HTMLElement): VacancyModality {
  const t = normalizeText(textNear(card, "i_home_office"));
  if (t.includes("presencial y remoto")) return "Híbrido";
  if (t.includes("remoto")) return "Remoto";
  return "Presencial";
}

function companyOf(card: HTMLElement): string {
  const link = card.querySelector("a[offer-grid-article-company-url]")?.text.trim();
  if (link) return link;
  const p = card.querySelectorAll("p.fs16").find((e) => e.classList.contains("dFlex"));
  return (
    p?.text
      .replace(/\d+(\.\d+)?/g, "")
      .replace(/\s+/g, " ")
      .trim() || "Empresa no indicada"
  );
}

interface Card {
  readonly vacancy: RawVacancy;
  readonly href: string;
}

function readCards(html: string, today: string): Card[] {
  const cards: Card[] = [];
  for (const card of parse(html).querySelectorAll("article.box_offer")) {
    const a = card.querySelector("h2 a.js-o-link");
    const href = (a?.getAttribute("href") ?? "").split("#")[0] ?? "";
    const published = parsePublished(card.querySelector("p.fc_aux")?.text ?? "", today);
    if (a === null || href === "" || published === null) continue;
    const location = card.querySelectorAll("p.fs16").find((e) => !e.classList.contains("dFlex"));
    const salary = textNear(card, "i_salary");
    cards.push({
      href,
      vacancy: {
        title: a.text.trim(),
        company: companyOf(card),
        link: `${BASE}${href}`,
        location: location?.querySelector("span.mr10")?.text.trim() ?? "",
        modality: modalityOf(card),
        salary: salary === "" ? null : salary,
        publishedOn: published.publishedOn,
        publishedApprox: published.approx,
        description: null,
        applicants: null,
      },
    });
  }
  return cards;
}

export const computrabajoAdapter: PortalAdapter = {
  id: "computrabajo",
  async search(query, ctx) {
    const today = mexicoToday(ctx.clock.now());
    const cards = new Map<string, Card>();

    for (const base of listingUrls(query)) {
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const res = await getHtml(ctx, `${base}&p=${page}`);
        if (!res.ok) {
          if (page === 1 && cards.size === 0) return failed(res.error, []);
          break;
        }
        const found = readCards(res.html, today);
        if (found.length === 0) {
          const root = parse(res.html);
          const title = root.querySelector("h1")?.text ?? "";
          const empty = LISTING_TITLE.test(title) || NO_OFFERS.test(root.text);
          if (page === 1 && !empty) return failed({ kind: "changed" }, []);
          break;
        }
        for (const c of found) if (!cards.has(c.href)) cards.set(c.href, c);
        ctx.onProgress(cards.size);
      }
    }

    const vacancies: RawVacancy[] = [];
    let details = 0;
    for (const { vacancy, href } of cards.values()) {
      if (details >= MAX_DETAILS || ctx.signal.aborted) {
        vacancies.push(vacancy);
        continue;
      }
      details += 1;
      const detail = await getHtml(ctx, `${BASE}${href}`);
      const job = detail.ok ? findJobPosting(detail.html) : null;
      const exact = parsePublished(str(job?.datePosted), today);
      const description = htmlToText(str(job?.description));
      vacancies.push({
        ...vacancy,
        description: description === "" ? null : description,
        ...(exact === null ? {} : { publishedOn: exact.publishedOn, publishedApprox: exact.approx }),
      });
    }
    return { ok: true, vacancies };
  },
};

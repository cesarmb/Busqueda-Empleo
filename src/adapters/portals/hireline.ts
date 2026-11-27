import { type HTMLElement, parse } from "node-html-parser";
import { mexicoToday, parsePublished } from "../../domain/dates.js";
import { normalizeText } from "../../domain/text.js";
import type { VacancyModality } from "../../domain/vacancy.js";
import { failed, findJobPosting, getHtml, htmlToText, str, topicMatches } from "./common.js";
import type { PortalAdapter, PortalQuery, RawVacancy } from "./types.js";

const BASE = "https://hireline.io";
const MAX_PAGES = 3;
const MAX_DETAILS = 30;
const LISTING_TITLE = /empleos de .* - p[aá]gina/i;
const ENGLISH = /Ingl[eé]s\s*:\s*Nivel\s+([A-Za-zÁÉÍÓÚáéíóú-]+)/;

function listingUrls(q: PortalQuery): { url: string; remote: boolean }[] {
  const kw = encodeURIComponent(q.topic.trim().toLowerCase());
  const urls: { url: string; remote: boolean }[] = [];
  if (q.modalities.includes("onsite") || q.modalities.includes("hybrid")) {
    urls.push({ url: `${BASE}/mx/empleos?jd=1&k=${kw}`, remote: false });
  }
  if (q.modalities.includes("remote")) {
    urls.push({ url: `${BASE}/remoto/empleos?l=latam&k=${kw}`, remote: true });
  }
  return urls;
}

/** "Ciudad de México - Híbrido" → Híbrido; "Remoto: México" → Remoto; lo demás, Presencial. */
function placeOf(raw: string, remoteBoard: boolean): { location: string; modality: VacancyModality } {
  const text = raw.replace(/\s+/g, " ").trim();
  const remote = /^remoto\s*:\s*(.*)$/i.exec(text);
  if (remote !== null) return { location: remote[1] ?? "", modality: "Remoto" };
  const [place = "", kind = ""] = text.split(/\s+-\s+/);
  const k = normalizeText(kind);
  const modality: VacancyModality =
    remoteBoard || k.includes("remoto") ? "Remoto" : k.includes("hibrido") ? "Híbrido" : "Presencial";
  return { location: place, modality };
}

/** "Java Cloud Engineer en Capital Empresarial Horizonte" → puesto y empresa (corta en el último " en "). */
function splitTitle(raw: string): { title: string; company: string } {
  const text = raw.replace(/\s+/g, " ").trim();
  const at = text.lastIndexOf(" en ");
  if (at <= 0) return { title: text, company: "Empresa no indicada" };
  return { title: text.slice(0, at), company: text.slice(at + 4) };
}

/** "Hace más de 30 días" no cabe en una ventana de 30 o menos. */
function tooOld(text: string, windowDays: number): boolean {
  const m = /m[aá]s de (\d+)/i.exec(text);
  return m !== null && Number(m[1]) >= windowDays;
}

interface Card {
  readonly vacancy: RawVacancy;
  readonly summary: string;
}

function readCards(html: string, remoteBoard: boolean, today: string, windowDays: number): Card[] {
  const cards: Card[] = [];
  for (const card of parse(html).querySelectorAll("a.hl-vacancy-card")) {
    const link = card.getAttribute("href") ?? "";
    const updated = textOf(card, ".updated-text").replace(/\.$/, "");
    const published = parsePublished(updated, today);
    if (!link.startsWith(`${BASE}/`) || published === null || tooOld(updated, windowDays)) continue;
    const { title, company } = splitTitle(textOf(card, ".vacancy-title"));
    const salary = textOf(card, ".vacancy-subtitle");
    cards.push({
      summary: textOf(card, ".vacancy-summary"),
      vacancy: {
        title,
        company,
        link,
        ...placeOf(textOf(card, ".vacancy-location"), remoteBoard),
        salary: salary === "" || /oculto/i.test(salary) ? null : salary,
        publishedOn: published.publishedOn,
        publishedApprox: published.approx,
        description: null,
        applicants: null,
      },
    });
  }
  return cards;
}

function textOf(card: HTMLElement, selector: string): string {
  return card.querySelector(selector)?.text.replace(/\s+/g, " ").trim() ?? "";
}

/** Identificador numérico de la vacante: la misma aparece en el tablero de México y en el remoto. */
function idOf(link: string): string {
  return /\/(\d+)\/?$/.exec(link)?.[1] ?? link;
}

export const hirelineAdapter: PortalAdapter = {
  id: "hireline",
  async search(query, ctx) {
    const today = mexicoToday(ctx.clock.now());
    const cards = new Map<string, Card>();

    for (const { url, remote } of listingUrls(query)) {
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const res = await getHtml(ctx, `${url}&page=${page}`);
        if (!res.ok) {
          if (page === 1 && cards.size === 0) return failed(res.error, []);
          break;
        }
        const found = readCards(res.html, remote, today, query.windowDays);
        if (found.length === 0) {
          const title = parse(res.html).querySelector("title")?.text ?? "";
          if (page === 1 && !LISTING_TITLE.test(title)) return failed({ kind: "changed" }, []);
          break;
        }
        const before = cards.size;
        for (const c of found) if (!cards.has(idOf(c.vacancy.link))) cards.set(idOf(c.vacancy.link), c);
        ctx.onProgress(cards.size);
        if (cards.size === before) break;
      }
    }

    const vacancies: RawVacancy[] = [];
    let details = 0;
    for (const { vacancy, summary } of cards.values()) {
      const onCard = topicMatches(query.topic, `${vacancy.title} ${summary}`);
      if (details >= MAX_DETAILS || ctx.signal.aborted) {
        if (onCard) vacancies.push(vacancy);
        continue;
      }
      details += 1;
      const detail = await getHtml(ctx, vacancy.link);
      if (!detail.ok) {
        if (onCard) vacancies.push(vacancy);
        continue;
      }
      const job = findJobPosting(detail.html);
      const text = htmlToText(str(job?.description));
      if (!onCard && !topicMatches(query.topic, text)) continue;
      const english = ENGLISH.exec(parse(detail.html).text)?.[1];
      const description = [english === undefined ? "" : `Inglés: Nivel ${english}.`, text]
        .filter((s) => s !== "")
        .join(" ");
      const exact = parsePublished(str(job?.datePosted), today);
      vacancies.push({
        ...vacancy,
        description: description === "" ? null : description,
        ...(exact === null ? {} : { publishedOn: exact.publishedOn, publishedApprox: exact.approx }),
      });
    }
    return { ok: true, vacancies };
  },
};

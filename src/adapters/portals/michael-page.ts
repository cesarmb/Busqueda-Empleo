import { parse } from "node-html-parser";
import { mexicoToday, parsePublished } from "../../domain/dates.js";
import { normalizeText } from "../../domain/text.js";
import type { VacancyModality } from "../../domain/vacancy.js";
import {
  failed,
  findJobPosting,
  getHtml,
  htmlToText,
  type PageOptions,
  str,
  topicMatches,
} from "./common.js";
import type { PortalAdapter, PortalContext, RawVacancy } from "./types.js";

const BASE = "https://www.michaelpage.com.mx";
const IT_LIST = `${BASE}/jobs/tecnolog%C3%ADas-de-la-informaci%C3%B3n?sort_by=most_recent&page=`;
const MAX_PAGES = 3;
const EMPTY_MARKER = /no tenemos ninguna oferta activa/i;
/** Su sitio tarda de 5 a más de 30 s por página (medido el 2026-12-03): 45 s y un reintento. */
const SLOW: PageOptions = { timeoutMs: 45_000, timeoutRetries: 1 };

interface Tile {
  readonly title: string;
  readonly href: string;
  readonly location: string;
  readonly remote: boolean;
  readonly salary: string | null;
  readonly summary: string;
}

function readTiles(html: string): Tile[] {
  return parse(html)
    .querySelectorAll(".job-tile")
    .map((t) => {
      const a = t.querySelector("h3 a");
      const salary = t.querySelector(".job-salary")?.text.replace(/\s+/g, " ").trim() ?? "";
      return {
        title: a?.text.trim() ?? "",
        href: a?.getAttribute("href") ?? "",
        location: t.querySelector(".job-location")?.text.trim() ?? "",
        remote: /remoto/i.test(t.querySelector(".job-nature")?.text ?? ""),
        salary: salary === "" ? null : (salary.split("(")[0] ?? salary).trim(),
        summary: `${t.querySelector(".job-summary")?.text ?? ""} ${t.querySelector(".bullet_points")?.text ?? ""}`,
      };
    })
    .filter((t) => t.title !== "" && t.href !== "");
}

function modalityOf(remote: boolean, detailHtml: string, description: string): VacancyModality {
  if (remote) return "Remoto";
  const summary = /Modalidad de empleo<\/dt>\s*<dd[^>]*>([^<]*)/i.exec(detailHtml)?.[1] ?? "";
  const text = normalizeText(`${summary} ${description}`);
  if (/remoto|remote/.test(normalizeText(summary))) return "Remoto";
  if (/hibrid|hybrid/.test(text)) return "Híbrido";
  if (/presencial|on-?site/.test(text)) return "Presencial";
  return "No especifica";
}

function clientOf(description: string): string {
  const after = /sobre nuestro cliente\s*(.*?)(descripci[oó]n|$)/i.exec(description)?.[1]?.trim() ?? "";
  const sector = after.replace(/\.$/, "").slice(0, 80).trim();
  return sector === "" ? "Michael Page (cliente no indicado)" : `Michael Page (cliente: ${sector})`;
}

async function collectTiles(
  ctx: PortalContext,
): Promise<
  | { readonly ok: true; readonly tiles: Tile[] }
  | { readonly ok: false; readonly error: Parameters<typeof failed>[0] }
> {
  const tiles: Tile[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const res = await getHtml(ctx, `${IT_LIST}${page}`, SLOW);
    if (!res.ok) return page === 0 ? res : { ok: true, tiles };
    const found = readTiles(res.html);
    if (found.length === 0) {
      if (page === 0 && !EMPTY_MARKER.test(res.html)) return { ok: false, error: { kind: "changed" } };
      break;
    }
    tiles.push(...found);
  }
  const ia = await getHtml(ctx, `${BASE}/jobs/ia`, SLOW);
  if (ia.ok) tiles.push(...readTiles(ia.html));
  const seen = new Set<string>();
  return { ok: true, tiles: tiles.filter((t) => !seen.has(t.href) && seen.add(t.href) !== undefined) };
}

export const michaelPageAdapter: PortalAdapter = {
  id: "michael_page",
  async search(query, ctx) {
    const listing = await collectTiles(ctx);
    if (!listing.ok) return failed(listing.error, []);
    const today = mexicoToday(ctx.clock.now());
    const vacancies: RawVacancy[] = [];

    for (const tile of listing.tiles.filter((t) => topicMatches(query.topic, `${t.title} ${t.summary}`))) {
      const detail = await getHtml(ctx, `${BASE}${tile.href}`, SLOW);
      if (!detail.ok) {
        if (detail.error.kind === "blocked" || ctx.signal.aborted) return failed(detail.error, vacancies);
        continue;
      }
      const job = findJobPosting(detail.html);
      const description = htmlToText(str(job?.description));
      const published = parsePublished(str(job?.datePosted), today);
      if (published === null) continue;
      vacancies.push({
        title: tile.title,
        company: clientOf(description),
        link: `${BASE}${tile.href}`,
        location: tile.location,
        modality: modalityOf(tile.remote, detail.html, description),
        salary: tile.salary,
        publishedOn: published.publishedOn,
        publishedApprox: published.approx,
        description: description === "" ? null : description,
        applicants: null,
      });
      ctx.onProgress(vacancies.length);
    }
    return { ok: true, vacancies };
  },
};

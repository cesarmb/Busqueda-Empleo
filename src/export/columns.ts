// Columnas y valores de la exportación, iguales para Excel y Google Sheets (contracts/export-formats.md).
import { sortByRecency, sortByScore } from "../domain/ordering.js";
import type { StoredVacancy } from "../storage/repositories/vacancies.js";
import { PORTAL_NAMES } from "../web/views/search.js";

export type Cell = string | number;

const BASE_HEADERS = [
  "Puesto",
  "Empresa",
  "Link",
  "Modalidad",
  "Ubicación",
  "Sueldo",
  "Publicada (aprox.)",
  "Tema",
  "Idioma",
  "Portal",
] as const;

export function exportHeaders(ranked: boolean): string[] {
  return ranked ? ["Ranking", ...BASE_HEADERS, "Puntaje (0-100)", "Por qué"] : [...BASE_HEADERS];
}

/** Filas en el orden recibido (el de la tabla); con ranking, Ranking y Puntaje como números. */
export function exportRows(vacancies: readonly StoredVacancy[], ranked: boolean): Cell[][] {
  return vacancies.map((v, i) => {
    const base: Cell[] = [
      v.title,
      v.company,
      v.link,
      v.modality,
      v.location,
      v.salary ?? "Sueldo no publicado",
      v.publishedOn,
      v.topic,
      v.english,
      v.portals.map((p) => PORTAL_NAMES[p]).join(" / "),
    ];
    return ranked ? [v.rank ?? i + 1, ...base, v.score ?? 0, v.why ?? ""] : base;
  });
}

/** Las filas en el orden de la tabla: por puntaje si hay ranking, si no por fecha (contracts/export-formats.md). */
export function tableOrder(
  rankingStatus: string,
  vacancies: readonly StoredVacancy[],
  today: string,
): StoredVacancy[] {
  return rankingStatus === "done" ? sortByScore(vacancies, today) : sortByRecency(vacancies, today);
}

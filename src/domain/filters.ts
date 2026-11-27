import { normalizeText } from "./text.js";
import type { Validation } from "./users.js";
import type { VacancyModality } from "./vacancy.js";

export type Modality = "onsite" | "hybrid" | "remote";
export type WindowDays = 1 | 7 | 15 | 30;

export interface SearchFilters {
  readonly topics: readonly string[];
  readonly windowDays: WindowDays;
  readonly modalities: readonly Modality[];
  readonly location: string;
  readonly salaryFloor: number | null;
}

export const DEFAULT_LOCATION = "Ciudad de México";
const MODALITY_ORDER: readonly Modality[] = ["onsite", "hybrid", "remote"];
const WINDOWS: readonly WindowDays[] = [1, 7, 15, 30];

export function validateFilters(input: {
  readonly topics: string | readonly string[];
  readonly windowDays: string | number;
  readonly modalities: readonly string[];
  readonly location?: string;
  readonly salaryFloor?: string | number | null;
}): Validation<SearchFilters> {
  const rawTopics = typeof input.topics === "string" ? input.topics.split(",") : input.topics;
  const topics = [...new Set(rawTopics.map((t) => t.trim()).filter((t) => t !== ""))];
  if (topics.length < 1 || topics.length > 5) {
    return { ok: false, error: "Escribe de 1 a 5 temas separados por coma" };
  }
  if (topics.some((t) => t.length < 2 || t.length > 40)) {
    return { ok: false, error: "Cada tema debe tener de 2 a 40 caracteres" };
  }

  const windowDays = Number(input.windowDays);
  if (!(WINDOWS as readonly number[]).includes(windowDays)) {
    return { ok: false, error: "La ventana debe ser de 1, 7, 15 o 30 días" };
  }

  if (
    input.modalities.length === 0 ||
    input.modalities.some((m) => !(MODALITY_ORDER as readonly string[]).includes(m))
  ) {
    return { ok: false, error: "Elige al menos una modalidad: presencial, híbrido o remoto" };
  }
  const modalities = MODALITY_ORDER.filter((m) => input.modalities.includes(m));

  let salaryFloor: number | null = null;
  const rawFloor = input.salaryFloor;
  if (rawFloor !== undefined && rawFloor !== null && String(rawFloor).trim() !== "") {
    const n = Number(rawFloor);
    if (!Number.isInteger(n) || n < 0) {
      return { ok: false, error: "El piso salarial debe ser un número entero mayor o igual a 0" };
    }
    salaryFloor = n;
  }

  const location = input.location?.trim() || DEFAULT_LOCATION;
  return {
    ok: true,
    value: { topics, windowDays: windowDays as WindowDays, modalities, location, salaryFloor },
  };
}

const CDMX_ALIASES = [
  "ciudad de mexico",
  "cdmx",
  "mexico city",
  "distrito federal",
  "mexico d.f",
  "mexico, d.f",
  "alvaro obregon",
  "azcapotzalco",
  "benito juarez",
  "coyoacan",
  "cuajimalpa",
  "cuauhtemoc",
  "gustavo a. madero",
  "iztacalco",
  "iztapalapa",
  "magdalena contreras",
  "miguel hidalgo",
  "milpa alta",
  "tlahuac",
  "tlalpan",
  "venustiano carranza",
  "xochimilco",
  "polanco",
];

const MEXICO_MARKERS = [
  "mexico",
  "cdmx",
  "aguascalientes",
  "baja california",
  "campeche",
  "chiapas",
  "chihuahua",
  "coahuila",
  "colima",
  "durango",
  "guanajuato",
  "guerrero",
  "hidalgo",
  "jalisco",
  "guadalajara",
  "michoacan",
  "morelos",
  "nayarit",
  "nuevo leon",
  "monterrey",
  "oaxaca",
  "puebla",
  "queretaro",
  "quintana roo",
  "san luis potosi",
  "sinaloa",
  "sonora",
  "tabasco",
  "tamaulipas",
  "tlaxcala",
  "veracruz",
  "yucatan",
  "zacatecas",
  "remoto",
  "remote",
];

function locationMatches(vacancyLocation: string, wanted: string): boolean {
  const loc = normalizeText(vacancyLocation);
  const target = normalizeText(wanted);
  const aliases = target === "ciudad de mexico" || target === "cdmx" ? CDMX_ALIASES : [target];
  return aliases.some((a) => loc.includes(a));
}

function isInMexico(vacancyLocation: string): boolean {
  const loc = normalizeText(vacancyLocation);
  return loc === "" || MEXICO_MARKERS.some((m) => loc.includes(m));
}

/** FR-010: presencial e híbrido solo en la ubicación elegida; remoto en cualquier parte de México. */
export function matchesGeography(
  vacancy: { readonly modality: VacancyModality; readonly location: string },
  filters: SearchFilters,
): boolean {
  if (vacancy.modality === "Remoto") {
    return filters.modalities.includes("remote") && isInMexico(vacancy.location);
  }
  const needed: Modality = vacancy.modality === "Híbrido" ? "hybrid" : "onsite";
  return filters.modalities.includes(needed) && locationMatches(vacancy.location, filters.location);
}

import { normalizeText } from "./text.js";

const MEXICO_TZ = "America/Mexico_City";
const DAY_MS = 86_400_000;

/** Fecha de hoy (AAAA-MM-DD) en hora de México. */
export function mexicoToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: MEXICO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Fecha y hora (AAAA-MM-DD HH:mm) en hora de México. */
export function mexicoDateTime(at: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MEXICO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

/** Hora (HH:MM:SS) en hora de México, para la consola de avance. */
export function mexicoClock(at: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: MEXICO_TZ,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(at);
}

function shift(today: string, days: number): string {
  return new Date(Date.parse(`${today}T12:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);
}

export interface Published {
  readonly publishedOn: string;
  readonly approx: boolean;
}

const NUMBER_WORDS: Readonly<Record<string, number>> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4 };

function amount(token: string): number | null {
  const n = Number(token);
  if (Number.isInteger(n) && n >= 0) return n;
  return NUMBER_WORDS[token] ?? null;
}

/** Convierte lo que muestra un portal en una fecha exacta o una aproximada (FR-013). */
export function parsePublished(text: string, today: string): Published | null {
  const raw = text.trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (iso?.[1] !== undefined) return { publishedOn: iso[1], approx: false };
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (dmy !== null) {
    const [, d, m, y] = dmy;
    return { publishedOn: `${y}-${(m ?? "").padStart(2, "0")}-${(d ?? "").padStart(2, "0")}`, approx: false };
  }

  const t = normalizeText(raw);
  if (t === "hoy" || /\b(minuto|minutos|hora|horas|segundos?)\b/.test(t)) {
    return { publishedOn: today, approx: false };
  }
  if (t === "ayer") return { publishedOn: shift(today, 1), approx: false };

  const match = /\b(\d+|un|una|uno|dos|tres|cuatro)\s+(dia|dias|semana|semanas|mes|meses)\b/.exec(t);
  if (match === null) return null;
  const n = amount(match[1] ?? "");
  const unit = match[2] ?? "";
  if (n === null) return null;
  if (unit.startsWith("dia")) {
    if (t.includes("mas de")) return { publishedOn: `Hace ~${n} días`, approx: true };
    return { publishedOn: shift(today, n), approx: false };
  }
  if (unit.startsWith("semana")) {
    return { publishedOn: `Hace ~${n} ${n === 1 ? "semana" : "semanas"}`, approx: true };
  }
  return { publishedOn: `Hace ~${n} ${n === 1 ? "mes" : "meses"}`, approx: true };
}

/** Edad en días; para aproximadas usa 7 días por semana y 30 por mes. */
export function ageInDays(p: Published, today: string): number {
  if (!p.approx) {
    return Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${p.publishedOn}T12:00:00Z`)) / DAY_MS);
  }
  const m = /~(\d+)\s+(d|semana|mes)/.exec(normalizeText(p.publishedOn));
  const n = Number(m?.[1] ?? "0");
  const unit = m?.[2] ?? "d";
  return unit === "semana" ? n * 7 : unit === "mes" ? n * 30 : n;
}

/** Dentro de la ventana si su edad no pasa de `windowDays` (hoy cuenta como edad 0). */
export function withinWindow(p: Published, today: string, windowDays: number): boolean {
  return ageInDays(p, today) <= windowDays;
}

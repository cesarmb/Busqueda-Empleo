// Fecha y hora de un post programado (003, FR-004, FR-006). La persona elige en hora de México; Publora recibe UTC.
// Nunca se programa al momento: al menos 10 minutos en el futuro.
import { mexicoDateTime, mexicoToday } from "../dates.js";
import type { WeekPlan } from "./types.js";
import { addDays } from "./week.js";

export const MIN_LEAD_MINUTES = 10;
export const DEFAULT_TIME = "09:00";
const MINUTE_MS = 60_000;

export interface LocalDateTime {
  readonly date: string;
  readonly time: string;
}

export interface ScheduleProposal extends LocalDateTime {
  readonly source: "plan" | "default";
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function isDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Fecha y hora en México (AAAA-MM-DD, HH:MM) → ISO en UTC. Corrige con el desfase real del día. */
export function mexicoToUtc(date: string, time: string): string {
  const wanted = Date.parse(`${date}T${time}:00.000Z`);
  // Primero suponiendo UTC-6; luego se ajusta con lo que marca el reloj de México en ese instante.
  const guess = wanted + 6 * 60 * MINUTE_MS;
  const shown = Date.parse(`${mexicoDateTime(new Date(guess)).replace(" ", "T")}:00.000Z`);
  return new Date(guess + (wanted - shown)).toISOString();
}

export function mexicoLocal(utcIso: string): LocalDateTime {
  const [date = "", time = ""] = mexicoDateTime(new Date(utcIso)).split(" ");
  return { date, time };
}

const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "mar 1 dic, 08:15" en hora de México, para la tarjeta y la confirmación. */
export function scheduleLabel(utcIso: string): string {
  const { date, time } = mexicoLocal(utcIso);
  const d = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${time}`;
}

/** El siguiente lunes a viernes después de hoy (hora de México). */
function nextBusinessDay(now: Date): string {
  let day = addDays(mexicoToday(now), 1);
  for (;;) {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) return day;
    day = addDays(day, 1);
  }
}

const isFuture = (date: string, time: string, now: Date) =>
  Date.parse(mexicoToUtc(date, time)) >= now.getTime() + MIN_LEAD_MINUTES * MINUTE_MS;

/**
 * Lo que se propone al programar (FR-004): el día y la hora de la tarjeta en el plan; si no tiene día, es de solo
 * interactuar o ya pasó, el siguiente día hábil a las 09:00.
 */
export function proposeSchedule(
  draft: { readonly weekStart: string; readonly dayIndex: number | null },
  plan: WeekPlan | undefined,
  now: Date,
): ScheduleProposal {
  const day = draft.dayIndex === null ? undefined : plan?.days[draft.dayIndex];
  if (day?.mode === "post" && draft.dayIndex !== null) {
    const date = addDays(draft.weekStart, draft.dayIndex);
    if (isFuture(date, day.time, now)) return { date, time: day.time, source: "plan" };
  }
  return { date: nextBusinessDay(now), time: DEFAULT_TIME, source: "default" };
}

export type ScheduleTimeCheck =
  | { readonly ok: true; readonly utcIso: string }
  | { readonly ok: false; readonly message: string };

export function validateScheduleTime(date: string, time: string, now: Date): ScheduleTimeCheck {
  if (!isDate(date)) return { ok: false, message: "Elige una fecha válida (AAAA-MM-DD)." };
  if (!TIME.test(time)) return { ok: false, message: "Elige una hora válida, de 00:00 a 23:59." };
  if (!isFuture(date, time, now)) {
    return {
      ok: false,
      message: `Elige una hora al menos ${MIN_LEAD_MINUTES} minutos en el futuro: el sitio nunca publica al momento.`,
    };
  }
  return { ok: true, utcIso: mexicoToUtc(date, time) };
}

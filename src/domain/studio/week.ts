// La semana del estudio va de lunes a domingo en hora de México (002, data-model.md). Las semanas se nombran por
// la fecha de su lunes, AAAA-MM-DD.
import { mexicoToday } from "../dates.js";

const DAY_MS = 86_400_000;

function toUtcDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

function format(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(day: string, days: number): string {
  return format(new Date(toUtcDate(day).getTime() + days * DAY_MS));
}

/** El lunes de la semana a la que pertenece el instante `now`, en hora de México. */
export function weekOf(now: Date): string {
  const today = mexicoToday(now);
  const weekday = toUtcDate(today).getUTCDay(); // 0 domingo … 6 sábado
  return addDays(today, -((weekday + 6) % 7));
}

/** El domingo con el que termina la semana que empieza en `weekStart`. */
export function weekEnd(weekStart: string): string {
  return addDays(weekStart, 6);
}

export function shiftWeek(weekStart: string, weeks: number): string {
  return addDays(weekStart, weeks * 7);
}

/** true si `value` es un lunes válido con formato AAAA-MM-DD. */
export function isWeekStart(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = toUtcDate(value);
  return !Number.isNaN(date.getTime()) && format(date) === value && date.getUTCDay() === 1;
}

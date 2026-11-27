import { normalizeText } from "./text.js";

const NOT_COMPARABLE = /\b(usd|dolares?|dlls?|anual(es)?|al ano|por ano|hora|semanal|quincenal)\b/;

/**
 * FR-009: con piso salarial, se descartan las vacantes cuyo sueldo mensual en pesos (el máximo del rango)
 * queda por debajo. Sin sueldo publicado o en otra unidad no se puede comparar y se conservan.
 */
export function meetsSalaryFloor(salary: string | null, floor: number | null): boolean {
  if (floor === null || salary === null) return true;
  const text = normalizeText(salary);
  if (NOT_COMPARABLE.test(text)) return true;
  const amounts = (text.match(/\d[\d,]*(\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, "")));
  if (amounts.length === 0) return true;
  return Math.max(...amounts) >= floor;
}

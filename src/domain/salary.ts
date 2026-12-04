import { normalizeText } from "./text.js";

const NOT_COMPARABLE = /\b(usd|dolares?|dlls?|hora|semanal|quincenal)\b/;
/** 005: Google Empleos da el sueldo anual ("De $600 k a $900 k por año"): se pasa a mensual. */
const YEARLY = /\b(anual(es)?|al ano|por ano)\b/;

/** Cantidades del texto, con "k" (miles) y "M" (millones) como las escribe Google Empleos. */
function amountsOf(text: string): number[] {
  return [...text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|m)?\b/g)].map((m) => {
    const n = Number((m[1] ?? "").replace(/,/g, ""));
    return m[2] === "k" ? n * 1_000 : m[2] === "m" ? n * 1_000_000 : n;
  });
}

/**
 * FR-009: con piso salarial, se descartan las vacantes cuyo sueldo mensual en pesos (el máximo del rango)
 * queda por debajo. Sin sueldo publicado o en otra unidad no se puede comparar y se conservan.
 */
export function meetsSalaryFloor(salary: string | null, floor: number | null): boolean {
  if (floor === null || salary === null) return true;
  const text = normalizeText(salary);
  if (NOT_COMPARABLE.test(text)) return true;
  const amounts = amountsOf(text);
  if (amounts.length === 0) return true;
  const top = Math.max(...amounts);
  return (YEARLY.test(text) ? top / 12 : top) >= floor;
}

// Validación del formulario del plan semanal (002, FR-009, FR-010; constitución II).
import { formulaById } from "../domain/studio/hook-formulas.js";
import type { AccountGroup, DayPlan, TargetAccount, WeekPlan } from "../domain/studio/types.js";
import type { Parsed } from "./studio-forms.js";

export const PLAN_ACCOUNT_ROWS = 10;
export const ACCOUNT_LIMITS: Readonly<Record<AccountGroup, number>> = { reach: 5, peer: 3, buyer: 2 };
const DAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

interface FormLike {
  get(name: string): string | null;
}

function parseDay(form: FormLike, i: number): Parsed<DayPlan> {
  const field = (name: string) => (form.get(`day${i}_${name}`) ?? "").trim();
  if (field("mode") !== "post") return { ok: true, value: { mode: "engage" } };
  const day = DAY_NAMES[i] ?? `día ${i + 1}`;
  const pillar = field("pillar");
  if (pillar.length === 0 || pillar.length > 40) {
    return { ok: false, message: `El ${day} necesita un tipo de contenido de 1 a 40 caracteres.` };
  }
  const formula = formulaById(field("formula"));
  if (formula === undefined) return { ok: false, message: `Elige una fórmula de gancho para el ${day}.` };
  const time = field("time");
  const m = /^(\d{2}):(\d{2})$/.exec(time);
  if (m === null || Number(m[1]) > 23 || Number(m[2]) > 59) {
    return { ok: false, message: `La hora del ${day} debe tener el formato HH:MM (por ejemplo 08:15).` };
  }
  const language = field("language");
  if (language !== "es" && language !== "en") return { ok: false, message: `Elige el idioma del ${day}.` };
  const topic = field("topic");
  if (topic.length > 200)
    return { ok: false, message: `El tema del ${day} no puede pasar de 200 caracteres.` };
  return { ok: true, value: { mode: "post", pillar, formulaId: formula.id, time, language, topic } };
}

function parseAccounts(form: FormLike): Parsed<TargetAccount[]> {
  const accounts: TargetAccount[] = [];
  for (let i = 0; i < PLAN_ACCOUNT_ROWS + 5; i += 1) {
    const name = (form.get(`acc${i}_name`) ?? "").trim();
    if (name === "") continue;
    const group = form.get(`acc${i}_group`);
    if (group !== "reach" && group !== "peer" && group !== "buyer") {
      return {
        ok: false,
        message: "Cada cuenta debe ser de alcance, colega o posible cliente o reclutador.",
      };
    }
    if (name.length > 80)
      return { ok: false, message: "El nombre de una cuenta no puede pasar de 80 caracteres." };
    const url = (form.get(`acc${i}_url`) ?? "").trim();
    if (url !== "" && (!url.startsWith("https://") || url.length > 300 || !URL.canParse(url))) {
      return { ok: false, message: `El enlace de ${name} debe empezar con https://.` };
    }
    accounts.push({ group, name, url: url === "" ? null : url });
  }
  for (const [group, limit] of Object.entries(ACCOUNT_LIMITS) as [AccountGroup, number][]) {
    if (accounts.filter((a) => a.group === group).length > limit) {
      return {
        ok: false,
        message: `Como máximo ${ACCOUNT_LIMITS.reach} cuentas de alcance, ${ACCOUNT_LIMITS.peer} colegas y ${ACCOUNT_LIMITS.buyer} posibles clientes o reclutadores.`,
      };
    }
  }
  return { ok: true, value: accounts };
}

export function parsePlanForm(form: FormLike): Parsed<WeekPlan> {
  const days: DayPlan[] = [];
  for (let i = 0; i < 7; i += 1) {
    const day = parseDay(form, i);
    if (!day.ok) return day;
    days.push(day.value);
  }
  const accounts = parseAccounts(form);
  if (!accounts.ok) return accounts;
  return { ok: true, value: { days, accounts: accounts.value } };
}

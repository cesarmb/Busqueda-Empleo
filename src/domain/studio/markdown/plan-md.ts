// plan.md de ida y vuelta (002, FR-011, research R8): el mismo formato de texto que usan las skills de Claude Code
// para el plan semanal. Leer un formato no copia contenido de terceros. Lo que no se reconoce se informa.
import { formulaById } from "../hook-formulas.js";
import type { AccountGroup, DayPlan, StudioLanguage, TargetAccount, WeekPlan } from "../types.js";

const DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
const SPANISH_DAYS = ["LUN", "MAR", "MIE", "JUE", "VIE", "SAB", "DOM"];
const GROUPS: Readonly<Record<string, AccountGroup>> = {
  reach: "reach",
  alcance: "reach",
  peer: "peer",
  peers: "peer",
  colega: "peer",
  colegas: "peer",
  buyer: "buyer",
  buyers: "buyer",
  cliente: "buyer",
  clientes: "buyer",
  reclutador: "buyer",
};

export function exportPlanMd(weekStart: string, plan: WeekPlan): string {
  const lines = [`WEEK OF ${weekStart}`, ""];
  plan.days.forEach((day, i) => {
    const name = DAYS[i] ?? "MON";
    if (day.mode === "engage") {
      lines.push(`${name}  engage only`);
      return;
    }
    const formula = formulaById(day.formulaId);
    const topic = day.topic === "" ? "" : `  - ${day.topic}`;
    lines.push(
      `${name}  ${day.time}  ${day.pillar}  #${day.formulaId} ${formula?.name ?? ""}${topic} [${day.language}]`,
    );
  });
  lines.push("", "ENGAGE  (5 reach / 3 peers / 2 buyers)");
  for (const a of plan.accounts) lines.push(`  ${a.group}  ${a.name}${a.url === null ? "" : `  ${a.url}`}`);
  return `${lines.join("\n")}\n`;
}

export interface PlanImport {
  readonly weekStart: string | null;
  readonly plan: WeekPlan;
  /** Líneas con texto que no se reconocieron, tal como venían. */
  readonly ignored: readonly string[];
}

/** 8:15am, 8:15 pm o 08:15 → 08:15 en 24 horas; null si no es una hora. */
function toTime(raw: string): string | null {
  const m = /^(\d{1,2}):(\d{2})\s*(am|pm)?$/i.exec(raw.trim());
  if (m === null) return null;
  let hours = Number(m[1]);
  const minutes = Number(m[2]);
  const meridiem = m[3]?.toLowerCase();
  if (meridiem !== undefined && (hours === 0 || hours > 12)) return null;
  if (meridiem === "pm" && hours < 12) hours += 12;
  if (meridiem === "am" && hours === 12) hours = 0;
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

const POST_LINE =
  /^(\S+)\s+(\d{1,2}:\d{2}\s*(?:am|pm)?)\s+(.+?)\s+#F?(\d{1,2})\b[^-[]*?(?:-\s+(.*?))?\s*(?:\[(es|en)\])?\s*$/i;
const ENGAGE_LINE = /^(\S+)\s+(?:engage only|solo interactuar)\s*$/i;

function dayIndexOf(token: string): number {
  const t = token.toUpperCase().normalize("NFD").replace(/\p{M}/gu, "");
  const i = DAYS.indexOf(t as (typeof DAYS)[number]);
  return i >= 0 ? i : SPANISH_DAYS.indexOf(t);
}

function parsePost(line: string): { index: number; day: DayPlan } | null {
  const m = POST_LINE.exec(line);
  if (m === null) return null;
  const index = dayIndexOf(m[1] ?? "");
  const time = toTime(m[2] ?? "");
  const formula = formulaById(`F${Number(m[4])}`);
  if (index < 0 || time === null || formula === undefined) return null;
  const language: StudioLanguage = m[6]?.toLowerCase() === "en" ? "en" : "es";
  return {
    index,
    day: {
      mode: "post",
      pillar: (m[3] ?? "").trim(),
      formulaId: formula.id,
      time,
      language,
      topic: (m[5] ?? "").trim(),
    },
  };
}

function parseAccount(line: string): TargetAccount | null {
  const parts = line.trim().split(/\s{2,}/);
  const group = GROUPS[(parts[0] ?? "").toLowerCase()];
  const name = (parts[1] ?? "").trim();
  if (group === undefined || name === "") return null;
  const url = parts[2]?.trim();
  return { group, name, url: url?.startsWith("https://") ? url : null };
}

export function importPlanMd(text: string): PlanImport {
  const days: DayPlan[] = Array.from({ length: 7 }, () => ({ mode: "engage" }));
  const accounts: TargetAccount[] = [];
  const ignored: string[] = [];
  let weekStart: string | null = null;
  let inEngage = false;
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (line.trim() === "") continue;
    const week = /^WEEK OF (\d{4}-\d{2}-\d{2})\s*$/i.exec(line.trim());
    if (week !== null) {
      weekStart = week[1] ?? null;
      continue;
    }
    if (/^ENGAGE\b/i.test(line.trim())) {
      inEngage = true;
      continue;
    }
    if (inEngage) {
      const account = parseAccount(line);
      if (account === null) ignored.push(line.trim());
      else accounts.push(account);
      continue;
    }
    if (ENGAGE_LINE.test(line) && dayIndexOf(line.split(/\s+/)[0] ?? "") >= 0) continue;
    const post = parsePost(line);
    if (post === null) ignored.push(line.trim());
    else days[post.index] = post.day;
  }
  return { weekStart, plan: { days, accounts }, ignored };
}

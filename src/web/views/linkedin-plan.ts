// Fase 1, Estrategia: el plan semanal (002, historia 3, FR-009 a FR-012). Guardar el plan no llama a la IA.
import { HOOK_FORMULAS } from "../../domain/studio/hook-formulas.js";
import type { AccountGroup, DayPlan, TargetAccount, WeekPlan } from "../../domain/studio/types.js";
import { addDays } from "../../domain/studio/week.js";
import { ACCOUNT_LIMITS } from "../../validation/studio-plan.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";

export const DAY_LABELS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

const GROUP_NAMES: Readonly<Record<AccountGroup, string>> = {
  reach: "Alcance",
  peer: "Colega",
  buyer: "Cliente o reclutador",
};

const ENGAGE: DayPlan = { mode: "engage" };

function dayFields(i: number, day: DayPlan, weekStart: string): SafeHtml {
  const post = day.mode === "post" ? day : undefined;
  const id = (name: string) => `day${i}_${name}`;
  return html`<fieldset class="plan-day">
    <legend>${DAY_LABELS[i] ?? ""} <small>${addDays(weekStart, i)}</small></legend>
    <label for="${id("mode")}">Qué toca</label>
    <select id="${id("mode")}" name="${id("mode")}">
      <option value="engage" ${post === undefined ? "selected" : ""}>Solo interactuar</option>
      <option value="post" ${post === undefined ? "" : "selected"}>Publicar</option>
    </select>
    <div class="plan-post">
    <label for="${id("pillar")}">Tipo de contenido</label>
    <input id="${id("pillar")}" name="${id("pillar")}" maxlength="40" value="${post?.pillar ?? ""}" placeholder="Prueba social">
    <label for="${id("formula")}">Fórmula de gancho</label>
    <select id="${id("formula")}" name="${id("formula")}">
      ${HOOK_FORMULAS.map(
        (f) =>
          html`<option value="${f.id}" ${f.id === (post?.formulaId ?? "F1") ? "selected" : ""}>${f.id} · ${f.name}</option>`,
      )}
    </select>
    <div class="plan-pair">
      <span><label for="${id("time")}">Hora</label>
      <input id="${id("time")}" name="${id("time")}" type="time" value="${post?.time ?? "08:30"}"></span>
      <span><label for="${id("language")}">Idioma</label>
      <select id="${id("language")}" name="${id("language")}">
        <option value="es" ${post?.language === "en" ? "" : "selected"}>Español</option>
        <option value="en" ${post?.language === "en" ? "selected" : ""}>Inglés</option>
      </select></span>
    </div>
    <label for="${id("topic")}">Tema</label>
    <input id="${id("topic")}" name="${id("topic")}" maxlength="200" value="${post?.topic ?? ""}">
    </div>
  </fieldset>`;
}

/** 10 filas fijas: 5 de alcance, 3 colegas y 2 posibles clientes o reclutadores. */
function accountRows(accounts: readonly TargetAccount[]): SafeHtml {
  const rows: SafeHtml[] = [];
  let i = 0;
  for (const [group, limit] of Object.entries(ACCOUNT_LIMITS) as [AccountGroup, number][]) {
    const mine = accounts.filter((a) => a.group === group);
    for (let n = 0; n < limit; n += 1, i += 1) {
      const a = mine[n];
      rows.push(html`<tr>
        <td>${GROUP_NAMES[group]}<input type="hidden" name="acc${i}_group" value="${group}"></td>
        <td><input name="acc${i}_name" maxlength="80" value="${a?.name ?? ""}" aria-label="Nombre (${GROUP_NAMES[group]} ${n + 1})"></td>
        <td><input name="acc${i}_url" type="url" maxlength="300" value="${a?.url ?? ""}" placeholder="https://" aria-label="Enlace (${GROUP_NAMES[group]} ${n + 1})"></td>
      </tr>`);
    }
  }
  return html`${rows}`;
}

export function strategyPhase(session: SessionContext, week: string, plan: WeekPlan | undefined): SafeHtml {
  const days = Array.from({ length: 7 }, (_, i) => plan?.days[i] ?? ENGAGE);
  return html`<p class="note">Planea la semana: cada día con post crea una tarjeta en el tablero. Guardar el plan no usa la IA.</p>
    <form method="post" action="/linkedin/plan" class="plan-form">
      <input type="hidden" name="_csrf" value="${session.csrfToken}">
      <input type="hidden" name="week" value="${week}">
      <div class="plan-days">${days.map((d, i) => dayFields(i, d, week))}</div>
      <h3>Cuentas para interactuar</h3>
      <div class="table-wrap"><table class="plan-accounts">
        <thead><tr><th scope="col">Grupo</th><th scope="col">Nombre</th><th scope="col">Enlace</th></tr></thead>
        <tbody>${accountRows(plan?.accounts ?? [])}</tbody>
      </table></div>
      <button type="submit">Guardar plan</button>
    </form>
    <div class="plan-files">
      ${plan === undefined ? "" : html`<a class="button secondary" href="/linkedin/plan.md?week=${week}" download>Exportar plan.md</a>`}
      <form method="post" action="/linkedin/plan/import" enctype="multipart/form-data" class="plan-import">
        <input type="hidden" name="_csrf" value="${session.csrfToken}">
        <input type="hidden" name="week" value="${week}">
        <label for="plan-file">Importar plan.md a esta semana</label>
        <input id="plan-file" name="file" type="file" accept=".md,text/markdown,text/plain" required>
        <button type="submit" class="secondary">Importar</button>
      </form>
    </div>`;
}

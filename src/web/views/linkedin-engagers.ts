// Quién interactuó con un post propio (003, historia 4, FR-021 a FR-025), dentro de Métricas. Traerlo cuesta (Apify,
// 💲); la clasificación sale de reglas propias con su motivo, se corrige a mano y la IA (💲) solo ve a los dudosos.
import { suggestFollowUps } from "../../domain/studio/classify.js";
import { estimateReaderCost } from "../../domain/studio/studio-apify-cost.js";
import type { Draft, Engager, EngagerClass } from "../../domain/studio/types.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";

export const CLASS_NAMES: Readonly<Record<EngagerClass, string>> = {
  recruiter: "Reclutador",
  buyer: "Posible cliente",
  peer: "Colega",
  other: "Otro",
  unknown: "Sin clasificar",
};

const KIND_NAMES: Readonly<Record<Engager["kind"], string>> = {
  liker: "reaccionó",
  commenter: "comentó",
  both: "reaccionó y comentó",
};

const SOURCE_NAMES: Readonly<Record<Engager["classSource"], string>> = {
  rules: "reglas",
  ai: "IA",
  user: "tú",
};

const csrf = (session: SessionContext) =>
  html`<input type="hidden" name="_csrf" value="${session.csrfToken}">`;

function nameOf(e: Engager): SafeHtml {
  return e.profileUrl === null
    ? html`${e.name}`
    : html`<a href="${e.profileUrl}" target="_blank" rel="noopener">${e.name}<span class="visually-hidden"> (se abre en otra pestaña)</span></a>`;
}

function personRow(session: SessionContext, e: Engager): SafeHtml {
  const id = `class-${e.id}`;
  return html`<tr>
    <th scope="row">${nameOf(e)}<small>${e.headline}</small></th>
    <td>${KIND_NAMES[e.kind]}</td>
    <td><strong>${CLASS_NAMES[e.class]}</strong><small>${e.classReason} · ${SOURCE_NAMES[e.classSource]}</small></td>
    <td class="engager-actions">
      <form method="post" action="/linkedin/engagers/${e.id}/class" class="inline">
        ${csrf(session)}
        <label for="${id}" class="visually-hidden">Clase de ${e.name}</label>
        <select id="${id}" name="class">
          ${(["recruiter", "buyer", "peer", "other"] as const).map(
            (c) => html`<option value="${c}" ${c === e.class ? "selected" : ""}>${CLASS_NAMES[c]}</option>`,
          )}
        </select>
        <button type="submit" class="secondary">Corregir</button>
      </form>
      ${
        e.class === "unknown"
          ? ""
          : html`<form method="post" action="/linkedin/engagers/${e.id}/to-plan" class="inline">${csrf(session)}
          <button type="submit" class="secondary">Agregar a mis cuentas</button></form>`
      }
    </td>
  </tr>`;
}

/** El bloque de quién interactuó de un post publicado con Publora. */
export function engagersBlock(session: SessionContext, draft: Draft, engagers: readonly Engager[]): SafeHtml {
  const cost = estimateReaderCost("engagers", 50).usd.toFixed(2);
  const fetchForm = html`<form method="post" action="/linkedin/drafts/${draft.id}/engagers" class="inline">
    ${csrf(session)}<input type="hidden" name="confirm" value="yes">
    <button type="submit" class="secondary">${engagers.length === 0 ? "Traer quién interactuó" : "Volver a traer"} 💲 <small>≈ US$${cost}</small></button>
  </form>`;
  if (engagers.length === 0) return html`<div class="engagers">${fetchForm}</div>`;
  const unknown = engagers.filter((e) => e.class === "unknown").length;
  const follow = suggestFollowUps(engagers);
  return html`<div class="engagers">
    <div class="engagers-head">
      <p><strong>${String(engagers.length)} personas</strong> interactuaron. Se borran solas a los 30 días.</p>
      ${fetchForm}
      ${
        unknown === 0
          ? ""
          : html`<form method="post" action="/linkedin/drafts/${draft.id}/engagers/classify" class="inline">
          ${csrf(session)}<input type="hidden" name="confirm" value="yes">
          <button type="submit" class="secondary">Clasificar ${String(unknown)} con IA 💲</button></form>`
      }
    </div>
    ${
      follow.length === 0
        ? ""
        : html`<h4>Seguimiento sugerido</h4>
      <ol class="follow-ups">${follow.map(
        (f) =>
          html`<li>${nameOf(f.engager)} <span class="tag">${CLASS_NAMES[f.engager.class]}</span> <strong>${f.action}</strong></li>`,
      )}</ol>`
    }
    <div class="table-wrap"><table class="engagers-table">
      <thead><tr><th scope="col">Persona</th><th scope="col">Qué hizo</th><th scope="col">Clase</th><th scope="col"><span class="visually-hidden">Acciones</span></th></tr></thead>
      <tbody>${engagers.map((e) => personRow(session, e))}</tbody>
    </table></div>
  </div>`;
}

// Centro de calidad del estudio (002, historia 1, FR-020 a FR-026). Funciona sin JavaScript (el servidor califica
// al guardar); con JavaScript, la nota y el resaltado se actualizan mientras se escribe.
import type { Draft } from "../../domain/studio/types.js";
import { findings } from "../../shared/humanizer/findings.js";
import { PARTS, type Score, scoreText } from "../../shared/humanizer/score.js";
import type { SessionContext } from "../router.js";
import { escapeHtml, html, raw, type SafeHtml } from "./html.js";
import { unsupportedNotice } from "./linkedin-create.js";

export const QUALITY_SCRIPT = "/static/js/client/humanizer-live.js";

/** La capa de resaltado que va detrás del editor (la misma que pinta el navegador). */
function marksLayer(text: string, score: Score): SafeHtml {
  let out = "";
  let at = 0;
  for (const m of score.marks) {
    if (m.start < at) continue;
    out += `${escapeHtml(text.slice(at, m.start))}<mark class="mark-${m.kind}" title="${escapeHtml(
      `${m.reason}. ${m.suggestion}`,
    )}">${escapeHtml(text.slice(m.start, m.end))}</mark>`;
    at = m.end;
  }
  return raw(`${out}${escapeHtml(text.slice(at))}\n`);
}

/** La lista de lo marcado, leída por lectores de pantalla y visible en el celular. */
export function findingsList(text: string, score: Score | null): SafeHtml {
  const found = score === null ? { items: [], more: 0 } : findings(text, score.marks);
  return html`<ul id="quality-findings" class="findings" aria-live="polite" aria-label="Lo que encontramos">${found.items.map(
    (f) => html`<li><q>${f.fragment}</q> ${f.reason}. <span class="note">${f.suggestion}</span></li>`,
  )}${found.more === 0 ? "" : html`<li class="note">y ${found.more} más</li>`}</ul>`;
}

function scorePanel(score: Score | null, text: string): SafeHtml {
  const value = (n: number | undefined) => (score === null || n === undefined ? "0" : String(n));
  return html`<aside class="score-panel" aria-label="Puntuación humana">
    <p class="score-total"><span class="lb">Puntuación humana</span>
      <strong data-score="total">${score === null || score.tooShort ? "—" : score.total}</strong>
      <span class="lb">meta 70 o más, ninguna menor a 55</span></p>
    <ul class="score-bars">
      ${PARTS.map(
        ({ key, name }) => html`<li><label for="bar-${key}">${name}</label>
        <meter id="bar-${key}" data-bar="${key}" min="0" max="100" low="55" optimum="100" value="${value(
          score?.[key],
        )}">${value(score?.[key])}</meter></li>`,
      )}
    </ul>
    <ul id="quality-missing" class="missing" aria-live="polite">${(score?.missing ?? []).map((m) => html`<li>${m}</li>`)}</ul>
    ${findingsList(text, score)}
  </aside>`;
}

function editor(text: string, score: Score | null, language: "es" | "en"): SafeHtml {
  return html`<div class="editor-row">
    <div class="editor">
      <div id="quality-marks" class="editor-marks" aria-hidden="true">${score === null ? "" : marksLayer(text, score)}</div>
      <label for="quality-text" class="visually-hidden">Texto del post</label>
      <textarea id="quality-text" name="text" rows="14" spellcheck="true">${text}</textarea>
    </div>
    <p class="editor-language"><label for="quality-language">Idioma</label>
      <select id="quality-language" name="language">
        <option value="es" ${language === "es" ? "selected" : ""}>Español</option>
        <option value="en" ${language === "en" ? "selected" : ""}>Inglés</option>
      </select>
      ${score?.mixed === true ? html`<span class="note">El texto mezcla idiomas: se usa el que tiene más palabras.</span>` : ""}
    </p>
  </div>`;
}

function csrf(session: SessionContext): SafeHtml {
  return html`<input type="hidden" name="_csrf" value="${session.csrfToken}">`;
}

function approvedBlock(session: SessionContext, draft: Draft): SafeHtml {
  const next = draft.status === "approved" ? "published" : draft.status === "published" ? "measured" : null;
  return html`<div class="approved" role="status">
    <p><strong>Aprobado${draft.exceptionReason === null ? "" : " con excepción"}.</strong>
      ${draft.exceptionReason === null ? "" : html`Motivo: ${draft.exceptionReason}.`}
      Cópialo y pégalo en LinkedIn; el sitio solo publica lo que programes y confirmes.</p>
    <button type="button" id="copy-text" class="secondary">Copiar texto</button>
    ${
      next === null
        ? ""
        : html`<form method="post" action="/linkedin/drafts/${draft.id}/status" class="inline">${csrf(session)}
        <input type="hidden" name="status" value="${next}">
        <button type="submit" class="secondary">Marcar como ${next === "published" ? "publicado" : "medido"}</button></form>`
    }
  </div>`;
}

/** `publish`: el panel para programar el post aprobado (003), solo con el permiso de publicar. */
export function qualityPhase(
  session: SessionContext,
  draft: Draft | undefined,
  publish?: SafeHtml,
): SafeHtml {
  if (draft === undefined) {
    return html`<p>Pega un borrador, escrito por ti o por una IA, y revisa qué tan humano suena. La nota se calcula aquí
      mismo, sin IA y sin costo.</p>
    <form method="post" action="/linkedin/drafts" class="quality-form">${csrf(session)}
      <input type="hidden" name="destination" value="quality">
      ${editor("", null, "es")}
      ${scorePanel(null, "")}
      <p class="actions"><button type="submit">Guardar y revisar</button></p>
    </form>`;
  }
  const score = scoreText(draft.content.text, { language: draft.language });
  const approved = draft.status === "approved" || draft.status === "published" || draft.status === "measured";
  const action = (path: string) => `/linkedin/drafts/${draft.id}${path}`;
  return html`${approved ? approvedBlock(session, draft) : ""}${publish ?? ""}
    ${unsupportedNotice(draft)}
    <form method="post" action="${action("")}" class="quality-form">${csrf(session)}
      ${editor(draft.content.text, score, draft.language)}
      ${scorePanel(score, draft.content.text)}
      <p class="actions">
        <button type="submit" class="secondary">Guardar cambios</button>
        <button type="submit" class="secondary" formaction="${action("/clean")}">Limpiar lo mecánico</button>
        <button type="submit" id="approve" formaction="${action("/approve")}" ${score.approvable ? "" : "disabled"}>Aprobar</button>
      </p>
      <details class="exception">
        <summary>Aprobar con excepción</summary>
        <p class="note">Si el detector se equivoca con tu texto, puedes aprobarlo igual explicando por qué.</p>
        <label for="exception-reason">Motivo (de 5 a 200 caracteres)</label>
        <input id="exception-reason" name="reason" maxlength="200">
        <button type="submit" class="secondary" formaction="${action("/approve-exception")}">Aprobar con excepción</button>
      </details>
      <p class="actions"><button type="submit" class="link-danger" formaction="${action("/delete")}">Borrar borrador</button></p>
    </form>`;
}

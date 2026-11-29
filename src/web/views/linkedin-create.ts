// Fase Creación del estudio (002, historia 2, FR-013 a FR-019): idea, fórmula, Generar (la única acción que gasta
// saldo), los 3 ganchos, el editor y la vista previa como en LinkedIn. Todo funciona también sin JavaScript.
import { type FormulaGoal, HOOK_FORMULAS } from "../../domain/studio/hook-formulas.js";
import { linkedinPreview } from "../../domain/studio/preview.js";
import type { Draft, StudioLanguage } from "../../domain/studio/types.js";
import { MAX_POST_LENGTH } from "../../shared/humanizer/score.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";

const GOALS: Readonly<Record<FormulaGoal, string>> = {
  comments: "comentarios",
  reposts: "compartidos",
  likes: "reacciones",
  saves: "guardados",
};

function csrf(session: SessionContext): SafeHtml {
  return html`<input type="hidden" name="_csrf" value="${session.csrfToken}">`;
}

function formulaSelect(selected: string | null): SafeHtml {
  return html`<label for="create-formula">Fórmula de gancho</label>
    <select id="create-formula" name="formula">
      <option value="" ${selected === null ? "selected" : ""}>Elige una fórmula</option>
      ${HOOK_FORMULAS.map(
        (f) =>
          html`<option value="${f.id}" ${f.id === selected ? "selected" : ""}>${f.id} · ${f.name}</option>`,
      )}
    </select>`;
}

function languageSelect(language: StudioLanguage): SafeHtml {
  return html`<label for="create-language">Idioma del post</label>
    <select id="create-language" name="language">
      <option value="es" ${language === "es" ? "selected" : ""}>Español</option>
      <option value="en" ${language === "en" ? "selected" : ""}>Inglés</option>
    </select>`;
}

/** Las 21 fórmulas, para elegir con su propósito, ejemplos y trampa a la vista. */
function formulaGallery(): SafeHtml {
  return html`<section class="formulas" aria-labelledby="formulas-title">
    <h3 id="formulas-title">Las 21 fórmulas</h3>
    <ul>
      ${HOOK_FORMULAS.map(
        (f) => html`<li><details>
          <summary><span class="formula-id">${f.id}</span> ${f.name} <span class="formula-goal">${GOALS[f.goal]}</span></summary>
          <p>${f.purpose}</p>
          <p class="formula-template">${f.template}</p>
          <p><strong>Ejemplo:</strong> ${f.exampleEs}</p>
          <p lang="en"><strong>Example:</strong> ${f.exampleEn}</p>
          <p class="note"><strong>Cuidado:</strong> ${f.trap}</p>
        </details></li>`,
      )}
    </ul>
  </section>`;
}

function preview(text: string): SafeHtml {
  const p = linkedinPreview(text);
  return html`<section class="post-preview" aria-labelledby="preview-title">
    <h3 id="preview-title">Vista previa</h3>
    <div class="post-card">
      <p class="post-text">${p.visible}${
        p.cut
          ? html`<span class="post-more"> …ver más</span><span class="post-hidden">${p.hidden}</span>`
          : ""
      }</p>
    </div>
    <p class="note">LinkedIn muestra unas 3 líneas (unos 210 caracteres) antes de «…ver más». Lo más importante va
      ahí. ${p.length.toLocaleString("en-US")} de ${MAX_POST_LENGTH.toLocaleString("en-US")} caracteres${
        p.overBy > 0 ? html`, <strong>sobran ${p.overBy}</strong>` : ""
      }.</p>
  </section>`;
}

function hooksChooser(draft: Draft): SafeHtml {
  if (draft.content.hooks.length === 0) return html``;
  return html`<fieldset class="hooks">
    <legend>Elige el gancho</legend>
    ${draft.content.hooks.map(
      (hook, i) =>
        html`<label class="hook"><input type="radio" name="chosenHook" value="${i}" ${
          draft.content.chosenHook === i ? "checked" : ""
        }> <span>${hook}</span></label>`,
    )}
    <button type="submit" class="secondary">Usar este gancho</button>
  </fieldset>`;
}

/** Datos del borrador que no vienen de tu idea, tu voz ni tus historias (FR-016). */
export function unsupportedNotice(draft: Draft): SafeHtml {
  if (draft.content.unsupported.length === 0) return html``;
  return html`<div class="unsupported" role="note">
    <p><strong>Revisa estos datos:</strong> no aparecen en tu idea, tu voz ni tus historias. Corrígelos o confírmalos
      antes de publicar.</p>
    <ul>${draft.content.unsupported.map((fact) => html`<li>${fact}</li>`)}</ul>
  </div>`;
}

export function createPhase(
  session: SessionContext,
  draft: Draft | undefined,
  options: { readonly canGenerate: boolean },
): SafeHtml {
  if (draft === undefined) {
    return html`<p>Escribe tu idea, elige una fórmula y genera tres ganchos y un borrador en tu voz, o escríbelo a mano.</p>
    <form method="post" action="/linkedin/drafts" class="create-form">${csrf(session)}
      <label for="create-idea">Idea del post</label>
      <textarea id="create-idea" name="idea" rows="3" maxlength="2000"></textarea>
      <div class="create-options">${formulaSelect(null)}${languageSelect("es")}</div>
      <p class="actions"><button type="submit">Crear borrador</button></p>
    </form>
    ${formulaGallery()}`;
  }
  const action = (path: string) => `/linkedin/drafts/${draft.id}${path}`;
  return html`<form method="post" action="${action("")}" class="create-form">${csrf(session)}
      <label for="create-idea">Idea del post</label>
      <textarea id="create-idea" name="idea" rows="3" maxlength="2000">${draft.content.idea}</textarea>
      <div class="create-options">${formulaSelect(draft.formulaId)}${languageSelect(draft.language)}</div>
      <p class="actions">
        <button type="submit" formaction="${action("/generate")}" ${options.canGenerate ? "" : "disabled"}>Generar con IA</button>
        <span class="note">${
          options.canGenerate
            ? "Una llamada a tu IA: gasta saldo de tu cuenta."
            : "Para generar, conecta tu IA y acepta el consentimiento del estudio. Puedes escribir a mano."
        }</span>
      </p>
      ${hooksChooser(draft)}
      <label for="create-text">Texto del post</label>
      <textarea id="create-text" name="text" rows="12">${draft.content.text}</textarea>
      ${unsupportedNotice(draft)}
      <p class="actions">
        <button type="submit" class="secondary">Guardar</button>
        <button type="submit" formaction="${action("/to-quality")}">Enviar a Calidad</button>
      </p>
    </form>
    ${preview(draft.content.text)}
    ${formulaGallery()}`;
}

// Fase 0 del estudio, Perfil (006): el formulario para pegar el perfil de LinkedIn, el marcador sobre 100 y las 12
// tarjetas en orden "arreglar primero". El portal nunca cambia el perfil: los cambios se pegan a mano.
import type { ProfileInput } from "../../domain/studio/profile-input.js";
import { MAX_EXPERIENCES, PROFILE_FIELD_LIMITS } from "../../domain/studio/profile-input.js";
import type { ProfileProposal, ProfileReview } from "../../domain/studio/profile-review.js";
import { BANNER_CHECKS, criterionOf, fixFirst, PHOTO_CHECKS } from "../../domain/studio/profile-rubric.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";

/** Habilita y deshabilita los botones de envío mientras la IA trabaja. */
export const DISABLE_ON_SUBMIT_SCRIPT = "/static/js/client/disable-on-submit.js";
/** Los botones "Copiar bloque". */
export const COPY_BLOCK_SCRIPT = "/static/js/client/copy-block.js";

export const MANUAL_PASTE_NOTICE =
  "El portal nunca cambia tu perfil de LinkedIn: tú copias las mejoras y las pegas a mano.";

export interface ProfilePhaseInput {
  readonly session: SessionContext;
  readonly profile: ProfileInput;
  readonly review: ProfileReview | undefined;
  /** La reseña no corresponde al perfil guardado. */
  readonly stale: boolean;
  /** La persona tiene perfil de voz (Fase 1). */
  readonly hasVoice: boolean;
  /** Se pidió proponer y no había secciones con puntos perdidos. */
  readonly nothingToPropose: boolean;
  /** Hay perfil o reseña guardados que se pueden borrar. */
  readonly hasSaved: boolean;
  /** Se pidió borrar: mostrar la confirmación. */
  readonly confirmDelete: boolean;
}

const SECTION_NAMES: Readonly<Record<ProfileProposal["section"], string>> = {
  headline: "Titular",
  about: "Acerca de",
  current_role: "Puesto actual",
  experience_1: "Experiencia 1",
  experience_2: "Experiencia 2",
  experience_3: "Experiencia 3",
  featured: "Destacados",
  skills: "Aptitudes",
};

const textArea = (name: string, label: string, value: string, max: number, rows = 4, hint?: string) =>
  html`<label for="profile-${name}">${label}</label>
  ${hint === undefined ? "" : html`<small class="hint" id="profile-${name}-hint">${hint}</small>`}
  <textarea id="profile-${name}" name="${name}" rows="${rows}" maxlength="${max}"${
    hint === undefined ? "" : html` aria-describedby="profile-${name}-hint"`
  }>${value}</textarea>`;

const checkbox = (name: string, label: string, checked: boolean) =>
  html`<label class="check"><input type="checkbox" name="${name}"${checked ? html` checked` : ""}> ${label}</label>`;

function profileForm(input: ProfilePhaseInput): SafeHtml {
  const p = input.profile;
  const limits = PROFILE_FIELD_LIMITS;
  const experiences = Array.from({ length: MAX_EXPERIENCES }, (_, i) =>
    textArea(
      `experience_${i + 1}`,
      `Experiencia reciente ${i + 1}`,
      p.experiences[i] ?? "",
      limits.experience,
      4,
    ),
  );
  return html`<form method="post" action="/linkedin/profile" class="profile-form" data-disable-on-submit>
    <input type="hidden" name="_csrf" value="${input.session.csrfToken}">
    <label for="profile-target">Puesto o tema que buscas</label>
    <input id="profile-target" name="target" type="text" maxlength="${limits.target}" value="${p.target}" required>
    ${textArea("headline", "Titular", p.headline, limits.headline, 2)}
    ${textArea("about", "Acerca de", p.about, limits.about, 8)}
    ${textArea("current_role", "Puesto actual (con su descripción)", p.currentRole, limits.currentRole, 5)}
    ${experiences}
    ${textArea("featured", "Destacados", p.featured, limits.featured, 3, "Qué tienes fijado: títulos y una línea de cada uno.")}
    ${textArea("skills", "Aptitudes", p.skills, limits.skills, 3)}
    <label for="profile-url">URL de tu perfil</label>
    <input id="profile-url" name="url" type="text" maxlength="${limits.url}" value="${p.url}" placeholder="https://www.linkedin.com/in/tu-nombre">
    ${textArea("recommendations", "Recomendaciones recibidas", p.recommendations, limits.recommendations, 4)}
    <fieldset>
      <legend>Tu foto (la calificas tú)</legend>
      ${PHOTO_CHECKS.map((c) => checkbox(`photo_${c.key}`, c.label, p.photo[c.key]))}
    </fieldset>
    <fieldset>
      <legend>Tu banner (lo calificas tú)</legend>
      ${BANNER_CHECKS.map((c) => checkbox(`banner_${c.key}`, c.label, p.banner[c.key]))}
    </fieldset>
    <div class="actions">
      <button type="submit" class="secondary">Guardar</button>
      <button type="submit" formaction="/linkedin/profile/score" name="confirm" value="yes">💲 Calificar con IA</button>
    </div>
    <p class="note">Calificar usa tu IA de Conectar y gasta de tu saldo. Guardar no llama a la IA.</p>
  </form>`;
}

function criterionCard(c: ProfileReview["criteria"][number]): SafeHtml {
  const rubric = criterionOf(c.id);
  const full = c.points >= rubric.max;
  return html`<li class="criterion" data-criterion="${c.id}">
    <h4>${rubric.name} <span class="criterion-points">${c.points} de ${rubric.max}</span></h4>
    ${full ? html`<p>Completo.</p>` : html`<p><strong>Qué falta:</strong> ${c.missing}</p>`}
    <p class="note"><strong>Por qué importa:</strong> ${c.why}</p>
  </li>`;
}

function compare(p: ProfileProposal): SafeHtml {
  const block = `proposal-${p.section}`;
  const proposal =
    p.error !== undefined
      ? html`<p class="alert" role="status">${p.error}</p>`
      : html`<p class="compare-text" id="${block}">${p.text}</p>
        ${p.humanScore === null ? "" : html`<p class="note">Humanizador: ${p.humanScore}/100</p>`}
        <button type="button" class="secondary" data-copy-target="${block}" data-copy-status="${block}-status">Copiar bloque</button>
        <span class="copy-status" id="${block}-status" aria-live="polite"></span>`;
  return html`<section class="compare" data-section="${p.section}" aria-labelledby="${block}-title">
    <h4 id="${block}-title">${SECTION_NAMES[p.section]}</h4>
    <div class="compare-columns">
      <div class="compare-side"><h5>Texto actual</h5><p class="compare-text">${p.current}</p></div>
      <div class="compare-side"><h5>Propuesta optimizada</h5>${proposal}</div>
    </div>
  </section>`;
}

function proposalsView(input: ProfilePhaseInput, review: ProfileReview): SafeHtml {
  const canPropose = !input.stale;
  const proposals = review.proposals ?? [];
  return html`<section class="profile-proposals" aria-labelledby="profile-proposals-title">
    <h3 id="profile-proposals-title">Propuestas de cambio</h3>
    ${
      canPropose
        ? html`<form method="post" action="/linkedin/profile/propose" data-disable-on-submit>
        <input type="hidden" name="_csrf" value="${input.session.csrfToken}">
        <button type="submit" name="confirm" value="yes">💲 Proponer cambios</button>
        <span class="note">Una sola llamada a tu IA para todas las secciones que pierden puntos.</span>
      </form>`
        : ""
    }
    ${input.nothingToPropose ? html`<p class="note" role="status">Nada que proponer: las secciones que se pueden reescribir ya tienen todos sus puntos.</p>` : ""}
    ${
      proposals.length > 0 && !input.hasVoice
        ? html`<p class="note">Estas propuestas salieron con tono neutro porque aún no tienes perfil de voz. Créalo o impórtalo (por ejemplo desde voice.md) en la <a href="/linkedin?phase=strategy">Fase 1, Estrategia</a>.</p>`
        : ""
    }
    ${proposals.map(compare)}
  </section>`;
}

function reviewView(review: ProfileReview, stale: boolean): SafeHtml {
  const progress =
    review.previousTotal === null
      ? ""
      : html`<p class="profile-progress">antes ${review.previousTotal}, ahora ${review.total}</p>`;
  return html`<section class="profile-review" aria-labelledby="profile-review-title">
    <h3 id="profile-review-title">Tu calificación</h3>
    ${
      stale
        ? html`<p class="alert" role="status">Tu calificación está desactualizada: cambiaste el perfil después de calificarlo. Vuelve a calificar.</p>`
        : ""
    }
    <p class="profile-score"><strong class="profile-total">${review.total}</strong> /100</p>
    ${progress}
    <ol class="criteria-cards">${fixFirst(review.criteria).map(criterionCard)}</ol>
  </section>`;
}

function deleteView(input: ProfilePhaseInput): SafeHtml {
  if (input.confirmDelete)
    return html`<form method="post" action="/linkedin/profile/delete" class="confirm-delete" role="alertdialog" aria-labelledby="profile-delete-title">
      <input type="hidden" name="_csrf" value="${input.session.csrfToken}">
      <h3 id="profile-delete-title">Borrar mi perfil pegado</h3>
      <p>Se borran el texto que pegaste, tu calificación y las propuestas. No se puede deshacer. Tu perfil de LinkedIn no cambia.</p>
      <button type="submit" name="confirm" value="yes" class="link-danger">Sí, borrar mi perfil pegado</button>
      <a href="/linkedin?phase=profile">Cancelar</a>
    </form>`;
  if (!input.hasSaved) return html``;
  return html`<form method="post" action="/linkedin/profile/delete" class="profile-delete">
    <input type="hidden" name="_csrf" value="${input.session.csrfToken}">
    <button type="submit" class="link-danger">Borrar mi perfil pegado</button>
  </form>`;
}

export function profilePhase(input: ProfilePhaseInput): SafeHtml {
  return html`<p class="note profile-notice">${MANUAL_PASTE_NOTICE}</p>
  ${input.confirmDelete ? deleteView(input) : ""}
  ${input.review === undefined ? "" : reviewView(input.review, input.stale)}
  ${input.review === undefined ? "" : proposalsView(input, input.review)}
  <h3>Pega tu perfil</h3>
  ${profileForm(input)}
  ${input.confirmDelete ? "" : deleteView(input)}`;
}

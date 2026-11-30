// Fase 1, Estrategia (002, historias 3 y 4): perfil de voz, entrevista con Story Bank y plan semanal. Solo "Siguiente
// pregunta" llama a la IA (💲); lo demás se guarda sin costo.
import type { Story, StoryTopic, Voice, WeekPlan } from "../../domain/studio/types.js";
import { STORY_TOPICS } from "../../validation/studio-voice.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";
import { strategyPhase } from "./linkedin-plan.js";

export const STORY_TOPIC_NAMES: Readonly<Record<StoryTopic, string>> = {
  role: "Rol",
  number: "Número o resultado",
  turning_point: "Momento clave",
  lesson: "Aprendizaje",
  position: "Postura",
  other: "Otro",
};

export interface PendingQuestion {
  readonly topic: StoryTopic;
  readonly question: string;
  readonly answer: string;
}

export interface StrategyInput {
  readonly session: SessionContext;
  readonly week: string;
  readonly plan: WeekPlan | undefined;
  readonly voice: Voice | undefined;
  readonly stories: readonly Story[];
  /** La pregunta que se está respondiendo, si la hay. */
  readonly interview?: PendingQuestion;
  /** true si hay IA conectada y consentimiento del estudio. */
  readonly canInterview: boolean;
}

const csrf = (session: SessionContext) =>
  html`<input type="hidden" name="_csrf" value="${session.csrfToken}">`;

function topicSelect(id: string, selected: StoryTopic): SafeHtml {
  return html`<label for="${id}">Tema</label>
    <select id="${id}" name="topic">
      ${STORY_TOPICS.map(
        (t) =>
          html`<option value="${t}" ${t === selected ? "selected" : ""}>${STORY_TOPIC_NAMES[t]}</option>`,
      )}
    </select>`;
}

function languageSelect(id: string): SafeHtml {
  return html`<label for="${id}">Idioma de la pregunta</label>
    <select id="${id}" name="language">
      <option value="es" selected>Español</option>
      <option value="en">Inglés</option>
    </select>`;
}

function voiceBlock(input: StrategyInput): SafeHtml {
  const v = input.voice;
  const list = (items: readonly string[] | undefined) => (items ?? []).join(", ");
  return html`<details class="strategy-block" ${v === undefined ? "open" : ""}>
    <summary>Perfil de voz <small>${v === undefined ? "sin perfil" : "guardado"}</small></summary>
    <p class="note">Cómo escribes. La IA lo usa para que el borrador suene a ti.</p>
    <form method="post" action="/linkedin/voice" class="voice-form">
      ${csrf(input.session)}
      <label for="voice-who">Quién soy</label>
      <textarea id="voice-who" name="whoIAm" rows="3" maxlength="1000">${v?.whoIAm ?? ""}</textarea>
      <label for="voice-audience">A quién le escribo</label>
      <textarea id="voice-audience" name="audience" rows="2" maxlength="1000">${v?.audience ?? ""}</textarea>
      <label for="voice-tone">Cómo sueno</label>
      <textarea id="voice-tone" name="tone" rows="2" maxlength="1000">${v?.tone ?? ""}</textarea>
      <label for="voice-use">Palabras que uso <small>separadas por comas</small></label>
      <input id="voice-use" name="wordsIUse" value="${list(v?.wordsIUse)}">
      <label for="voice-avoid">Palabras que evito <small>separadas por comas</small></label>
      <input id="voice-avoid" name="wordsIAvoid" value="${list(v?.wordsIAvoid)}">
      <label for="voice-topics">Temas <small>separados por comas</small></label>
      <input id="voice-topics" name="topics" value="${list(v?.topics)}">
      <button type="submit">Guardar voz</button>
    </form>
    <div class="plan-files">
      ${v === undefined ? "" : html`<a class="button secondary" href="/linkedin/voice.md" download>Exportar voice.md</a>`}
      <form method="post" action="/linkedin/voice/import" enctype="multipart/form-data" class="plan-import">
        ${csrf(input.session)}
        <label for="voice-file">Importar voice.md</label>
        <input id="voice-file" name="file" type="file" accept=".md,text/markdown,text/plain" required>
        <button type="submit" class="secondary">Importar</button>
      </form>
    </div>
  </details>`;
}

function interviewForm(input: StrategyInput): SafeHtml {
  const q = input.interview;
  if (q === undefined) {
    return html`<form method="post" action="/linkedin/interview" class="interview">
      ${csrf(input.session)}
      <p>Tu IA te hace una pregunta sobre tu carrera; tu respuesta queda guardada como historia.</p>
      ${languageSelect("interview-language")}
      <button type="submit" ${input.canInterview ? "" : "disabled"}>Siguiente pregunta 💲</button>
      <small class="note">Cada pregunta usa tu saldo de IA.</small>
    </form>`;
  }
  return html`<form method="post" action="/linkedin/stories" class="interview">
    ${csrf(input.session)}
    <input type="hidden" name="topic" value="${q.topic}">
    <input type="hidden" name="question" value="${q.question}">
    <p class="interview-question"><span class="formula-goal">${STORY_TOPIC_NAMES[q.topic]}</span> ${q.question}</p>
    <label for="interview-answer">Tu respuesta</label>
    <textarea id="interview-answer" name="answer" rows="5" maxlength="4000">${q.answer}</textarea>
    ${languageSelect("interview-language")}
    <div class="actions">
      <button type="submit">Guardar respuesta</button>
      <button type="submit" class="secondary" formaction="/linkedin/interview" ${input.canInterview ? "" : "disabled"}>Guardar y siguiente pregunta 💲</button>
    </div>
  </form>`;
}

function storyItem(session: SessionContext, story: Story): SafeHtml {
  const id = `story-${story.id}`;
  return html`<li><details class="story">
    <summary><span class="formula-goal">${STORY_TOPIC_NAMES[story.topic]}</span> ${story.answer.slice(0, 90)}${
      story.answer.length > 90 ? "…" : ""
    }</summary>
    <form method="post" action="/linkedin/stories/${story.id}" class="story-form">
      ${csrf(session)}
      ${topicSelect(`${id}-topic`, story.topic)}
      <label for="${id}-question">Pregunta</label>
      <input id="${id}-question" name="question" maxlength="500" value="${story.question}">
      <label for="${id}-answer">Respuesta</label>
      <textarea id="${id}-answer" name="answer" rows="4" maxlength="4000">${story.answer}</textarea>
      <div class="actions">
        <button type="submit">Guardar cambios</button>
        <button type="submit" class="secondary" formaction="/linkedin/stories/${story.id}/delete">Borrar</button>
      </div>
    </form>
  </details></li>`;
}

function storiesBlock(input: StrategyInput): SafeHtml {
  const count = input.stories.length;
  return html`<details class="strategy-block" open>
    <summary>Entrevista y Story Bank <small>${count === 1 ? "1 historia" : `${count} historias`}</small></summary>
    ${interviewForm(input)}
    ${count === 0 ? html`<p class="note">Todavía no hay historias.</p>` : html`<ul class="stories">${input.stories.map((s) => storyItem(input.session, s))}</ul>`}
    <details class="story-new">
      <summary>Agregar una historia a mano</summary>
      <form method="post" action="/linkedin/stories" class="story-form">
        ${csrf(input.session)}
        ${topicSelect("story-new-topic", "other")}
        <label for="story-new-answer">Historia</label>
        <textarea id="story-new-answer" name="answer" rows="4" maxlength="4000"></textarea>
        <button type="submit">Guardar historia</button>
      </form>
    </details>
  </details>`;
}

export function strategyView(input: StrategyInput): SafeHtml {
  return html`${voiceBlock(input)}
    ${storiesBlock(input)}
    <details class="strategy-block" open>
      <summary>Plan semanal <small>${input.plan === undefined ? "sin plan" : "guardado"}</small></summary>
      ${strategyPhase(input.session, input.week, input.plan)}
    </details>`;
}

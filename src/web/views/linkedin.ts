// Pantalla del estudio de LinkedIn (002, FR-002 a FR-004): las 5 fases como pasos, la fase activa y el tablero de
// la semana. Comunidad y Métricas llegan en otra entrega.
import { AI_PROVIDER_NAMES, type AiProvider } from "../../domain/ranking-provider.js";
import { BOARD_COLUMNS, isOverdue } from "../../domain/studio/board.js";
import { scheduleLabel } from "../../domain/studio/schedule.js";
import type { Draft, Schedule, WeekPlan } from "../../domain/studio/types.js";
import { shiftWeek, weekEnd } from "../../domain/studio/week.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";
import { page } from "./layout.js";
import { DAY_LABELS } from "./linkedin-plan.js";
import { STUDIO_CONSENT_TEXTS } from "./studio-consent-texts.js";

export type StudioPhase = "strategy" | "create" | "quality" | "community" | "metrics";

export const STUDIO_PHASES: readonly StudioPhase[] = [
  "strategy",
  "create",
  "quality",
  "community",
  "metrics",
];

const PHASE_NAMES: Readonly<Record<StudioPhase, string>> = {
  strategy: "Estrategia",
  create: "Creación",
  quality: "Calidad",
  community: "Comunidad",
  metrics: "Métricas",
};

export interface StudioPageInput {
  readonly session: SessionContext;
  readonly phase: StudioPhase;
  readonly week: string;
  readonly plan: WeekPlan | undefined;
  readonly drafts: readonly Draft[];
  /** Programación vigente de cada borrador, por id (003). */
  readonly schedules?: ReadonlyMap<string, Schedule>;
  /** Proveedor de IA preferido en Conectar; null si no hay. */
  readonly provider: AiProvider | null;
  readonly consented: boolean;
  /** Hoy en hora de México (AAAA-MM-DD), para marcar las tarjetas atrasadas. */
  readonly today: string;
  /** Contenido de la fase activa (cada historia aporta el suyo). */
  readonly phaseContent?: SafeHtml;
  readonly message?: string;
  /** Scripts del navegador de la fase activa. */
  readonly scripts?: readonly string[];
  /** Interacciones de la semana contra la meta (003, FR-016). */
  readonly community?: { readonly done: number; readonly goal: number };
  /** Resumen de métricas de la semana (003, FR-020). */
  readonly metricsNote?: string;
}

function indicators(input: StudioPageInput): Readonly<Record<StudioPhase, string>> {
  const accounts = input.plan?.accounts.length ?? 0;
  const inDraft = input.drafts.filter((d) => d.status === "draft").length;
  const published = input.drafts.filter((d) => d.status === "published").length;
  const lastScored = [...input.drafts].reverse().find((d) => d.status === "quality" && d.scoreTotal !== null);
  return {
    strategy: input.plan === undefined ? "sin plan" : `plan listo · ${accounts} cuentas`,
    create: inDraft === 1 ? "1 borrador" : `${inDraft} borradores`,
    quality: lastScored === undefined ? "sin pendientes" : `huella ${lastScored.scoreTotal}`,
    community:
      input.community === undefined
        ? "sin interacciones"
        : `${input.community.done} de ${input.community.goal} interacciones`,
    metrics: input.metricsNote ?? (published === 0 ? "sin posts publicados" : `${published} por medir`),
  };
}

function phaseSteps(input: StudioPageInput): SafeHtml {
  const notes = indicators(input);
  const step = (phase: StudioPhase, n: number) => {
    const current = phase === input.phase;
    return html`<li><a class="step" href="/linkedin?phase=${phase}&week=${input.week}" ${
      current ? html`aria-current="step"` : ""
    }><span class="step-n" aria-hidden="true">${n}</span><span>${PHASE_NAMES[phase]}<small>${notes[phase]}</small></span></a></li>`;
  };
  return html`<nav class="phases" aria-label="Fases de la semana"><ol>
    ${STUDIO_PHASES.map((p, i) => step(p, i + 1))}
  </ol></nav>`;
}

/** Comunidad y Métricas trabajan sobre posts publicados; mientras su historia no llegue, dicen qué harán. */
export function upcomingPhase(phase: "community" | "metrics"): SafeHtml {
  return phase === "community"
    ? html`<p class="note">Aquí vas a comentar los posts de tus cuentas del plan y responder los comentarios de tus
      posts, aprobando cada texto antes de que salga.</p>`
    : html`<p class="note">Aquí vas a ver las reacciones, comentarios, compartidos e impresiones de tus posts
      publicados, y qué fórmula te funciona mejor.</p>`;
}

/** Aviso para aceptar el consentimiento del estudio antes de cualquier llamada a la IA (FR-015a). */
export function studioConsent(input: StudioPageInput): SafeHtml {
  if (input.provider === null) {
    return html`<p class="note">Para que la IA te ayude, conecta tu llave de Claude, ChatGPT o Gemini en
      <a href="/connect">Conectar</a>. Mientras, puedes escribir a mano.</p>`;
  }
  const name = AI_PROVIDER_NAMES[input.provider];
  if (input.consented) {
    return html`<form method="post" action="/linkedin/consent/revoke" class="consent-inline">
      <input type="hidden" name="_csrf" value="${input.session.csrfToken}">
      <input type="hidden" name="phase" value="${input.phase}">
      <span>El estudio usa ${name}.</span> <button type="submit" class="secondary">Retirar consentimiento</button>
    </form>`;
  }
  const consent = STUDIO_CONSENT_TEXTS[input.provider];
  return html`<form method="post" action="/linkedin/consent" class="consent">
    <input type="hidden" name="_csrf" value="${input.session.csrfToken}">
      <input type="hidden" name="phase" value="${input.phase}">
    <p>${consent.text}</p>
    <p class="note">Versión ${consent.version}</p>
    <button type="submit">Aceptar y usar ${name}</button>
  </form>`;
}

function card(draft: Draft, input: StudioPageInput): SafeHtml {
  const title = draft.content.idea.trim() || draft.content.text.trim().slice(0, 60) || "Borrador sin título";
  const phase: StudioPhase = draft.status === "plan" || draft.status === "draft" ? "create" : "quality";
  const late = isOverdue(draft, input.today);
  const day = draft.dayIndex === null ? "" : `${(DAY_LABELS[draft.dayIndex] ?? "").slice(0, 3)} · `;
  const formula = draft.formulaId === null ? "" : `${draft.formulaId} · `;
  const schedule = input.schedules?.get(draft.id);
  const scheduled =
    schedule !== undefined && (schedule.status === "scheduled" || schedule.status === "unconfirmed")
      ? html`<span class="card-scheduled">Programado para ${scheduleLabel(schedule.scheduledAt)}</span>`
      : "";
  const link =
    schedule?.status === "published" && schedule.permalink !== null
      ? html`<a class="card-link" href="${schedule.permalink}" target="_blank" rel="noopener">Ver en LinkedIn<span class="visually-hidden"> (se abre en otra pestaña)</span></a>`
      : "";
  return html`<li class="card${late ? " late" : ""}"><a href="/linkedin?phase=${phase}&week=${input.week}&draft=${draft.id}">
    <span class="card-title">${title}</span>
    <span class="card-meta">${day}${formula}${draft.language.toUpperCase()}${draft.scoreTotal === null ? "" : ` · ${draft.scoreTotal}`}${
      draft.exceptionReason === null ? "" : " · con excepción"
    }</span>${scheduled}${late ? html`<span class="card-late">atrasada</span>` : ""}</a>${link}</li>`;
}

function board(input: StudioPageInput): SafeHtml {
  return html`<section class="board" aria-labelledby="board-title">
    <div class="board-head">
      <h2 id="board-title">Semana del ${input.week} al ${weekEnd(input.week)}</h2>
      <a href="/linkedin?phase=${input.phase}&week=${shiftWeek(input.week, -1)}">← Anterior</a>
      <a href="/linkedin?phase=${input.phase}&week=${shiftWeek(input.week, 1)}">Siguiente →</a>
    </div>
    <div class="board-columns">
      ${BOARD_COLUMNS.map(
        (c) => html`<div class="column" data-column="${c.status}">
        <h3>${c.name}</h3>
        <ul>${input.drafts.filter((d) => d.status === c.status).map((d) => card(d, input))}</ul>
      </div>`,
      )}
    </div>
  </section>`;
}

export function studioPage(input: StudioPageInput): SafeHtml {
  return page(
    "LinkedIn",
    input.session,
    html`<h1>LinkedIn</h1>
    ${input.message === undefined ? "" : html`<p class="alert" role="alert">${input.message}</p>`}
    <div class="studio">
      ${phaseSteps(input)}
      <section class="phase" aria-labelledby="phase-title">
        <h2 id="phase-title">${PHASE_NAMES[input.phase]}</h2>
        ${input.phase === "quality" ? "" : studioConsent(input)}
        ${input.phaseContent ?? ""}
      </section>
    </div>
    ${board(input)}`,
    { current: "linkedin", scripts: input.scripts ?? [] },
  );
}

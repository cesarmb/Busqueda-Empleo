// Programar un post aprobado (003, historia 1, FR-004 a FR-008). Primero se ve exactamente qué saldrá, en qué cuenta
// y cuándo; solo "Confirmar y programar" lo envía a Publora. Nunca se publica al momento.
import type { PublishingError } from "../../domain/studio/publishing-port.js";
import { type LocalDateTime, mexicoLocal, scheduleLabel } from "../../domain/studio/schedule.js";
import type { Draft, Schedule } from "../../domain/studio/types.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";

export interface PublishPanelInput {
  /** Llave vigente y cuenta elegida. */
  readonly connected: boolean;
  readonly accountName: string | null;
  readonly schedule: Schedule | undefined;
  /** Si se está confirmando: la fecha y hora propuestas y si otro post sale a la misma hora. */
  readonly confirm: (LocalDateTime & { readonly sameSlot: boolean }) | undefined;
}

const csrf = (session: SessionContext) =>
  html`<input type="hidden" name="_csrf" value="${session.csrfToken}">`;

function whenFields(value: LocalDateTime): SafeHtml {
  return html`<div class="schedule-when">
    <span><label for="schedule-date">Fecha</label>
      <input id="schedule-date" name="date" type="date" value="${value.date}" required></span>
    <span><label for="schedule-time">Hora (México)</label>
      <input id="schedule-time" name="time" type="time" value="${value.time}" required></span>
  </div>`;
}

function scheduledBlock(session: SessionContext, draft: Draft, schedule: Schedule): SafeHtml {
  const action = (path: string) => `/linkedin/drafts/${draft.id}/${path}`;
  if (schedule.status === "published") {
    return html`<div class="publish-panel" role="status">
      <p><strong>Publicado en LinkedIn</strong>${schedule.publishedAt === null ? "" : html` el ${scheduleLabel(schedule.publishedAt)}`}.
      ${schedule.permalink === null ? "" : html`<a href="${schedule.permalink}" target="_blank" rel="noopener">Ver en LinkedIn<span class="visually-hidden"> (se abre en otra pestaña)</span></a>`}</p>
    </div>`;
  }
  const pending = schedule.status === "unconfirmed";
  return html`<div class="publish-panel">
    <p><strong>Programado para ${scheduleLabel(schedule.scheduledAt)}</strong> (hora de México).
      ${pending ? "Ya pasó su hora y Publora todavía no confirma que salió; lo seguimos revisando." : ""}</p>
    ${
      pending
        ? ""
        : html`<form method="post" action="${action("reschedule")}" class="schedule-form">
      ${csrf(session)}<input type="hidden" name="confirm" value="yes">
      ${whenFields(mexicoLocal(schedule.scheduledAt))}
      <button type="submit" class="secondary">Mover a esta fecha y hora</button>
    </form>`
    }
    <form method="post" action="${action("unschedule")}" class="inline">
      ${csrf(session)}<input type="hidden" name="confirm" value="yes">
      <button type="submit" class="secondary">Cancelar la programación</button>
    </form>
  </div>`;
}

function confirmBlock(
  session: SessionContext,
  draft: Draft,
  accountName: string,
  confirm: NonNullable<PublishPanelInput["confirm"]>,
): SafeHtml {
  return html`<section class="publish-panel publish-confirm" aria-labelledby="confirm-title">
    <h3 id="confirm-title">Confirmar programación</h3>
    <p class="publish-warning">Al confirmar, <strong>se publica en LinkedIn</strong> en la fecha y hora que elijas, en la
      cuenta <strong>${accountName}</strong>. Hasta entonces puedes moverlo o cancelarlo.</p>
    <p class="lb">Esto es exactamente lo que saldrá:</p>
    <pre class="publish-text">${draft.content.text}</pre>
    <form method="post" action="/linkedin/drafts/${draft.id}/schedule" class="schedule-form">
      ${csrf(session)}<input type="hidden" name="confirm" value="yes">
      ${whenFields(confirm)}
      ${confirm.sameSlot ? html`<p class="note">Otro post tuyo ya está programado a esa hora: salen juntos.</p>` : ""}
      <div class="actions">
        <button type="submit">Confirmar y programar</button>
        <a class="button secondary" href="/linkedin?phase=quality&week=${draft.weekStart}&draft=${draft.id}">No, volver</a>
      </div>
    </form>
  </section>`;
}

export function publishPanel(session: SessionContext, draft: Draft, input: PublishPanelInput): SafeHtml {
  if (input.schedule !== undefined) return scheduledBlock(session, draft, input.schedule);
  if (!input.connected || input.accountName === null) {
    return html`<p class="note publish-panel">Para programarlo en LinkedIn, conecta tu llave de Publora y elige tu
      cuenta en <a href="/connect">Conectar</a>. Mientras, puedes copiarlo y pegarlo.</p>`;
  }
  if (input.confirm !== undefined) return confirmBlock(session, draft, input.accountName, input.confirm);
  return html`<p class="publish-panel"><a class="button" href="/linkedin?phase=quality&week=${draft.weekStart}&draft=${draft.id}&schedule=1">Programar en LinkedIn…</a>
    <span class="note">Primero verás el texto, la cuenta y la hora; nada sale sin tu confirmación.</span></p>`;
}

/** Qué decirle a la persona ante cada error de Publora, y con qué estado HTTP (contracts/http-routes.md). */
export function publishingMessage(failure: PublishingError): {
  readonly status: number;
  readonly text: string;
} {
  switch (failure.error) {
    case "invalid_key":
      return { status: 409, text: "Tu llave de Publora ya no sirve. Vuelve a conectarla en Conectar." };
    case "account_missing":
      return {
        status: 409,
        text: "Tu cuenta de LinkedIn ya no está conectada en Publora. Reconéctala allá.",
      };
    case "horizon":
      return {
        status: 422,
        text:
          failure.maxDate === undefined
            ? "Tu plan de Publora no permite programar tan lejos."
            : `Tu plan de Publora permite programar hasta el ${scheduleLabel(failure.maxDate)}.`,
      };
    case "limit_reached":
      return {
        status: 422,
        text:
          failure.limit === undefined
            ? "Llegaste al límite de tu plan de Publora."
            : `Llegaste al límite de tu plan de Publora (${failure.used ?? failure.limit} de ${failure.limit}).`,
      };
    case "not_editable":
      return { status: 409, text: "Publora ya no deja cambiar ese post: está publicándose o ya salió." };
    case "not_found":
      return { status: 409, text: "Publora ya no tiene ese post." };
    case "not_supported":
      return { status: 422, text: "Tu plan de Publora no incluye esa función." };
    case "too_long":
      return { status: 422, text: "El texto es más largo de lo que LinkedIn permite." };
    case "rate_limited":
      return {
        status: 503,
        text:
          failure.retryAfter === undefined
            ? "LinkedIn pidió esperar un momento; intenta de nuevo en unos minutos."
            : `LinkedIn pidió esperar; intenta de nuevo en ${Math.ceil(failure.retryAfter / 60)} minutos.`,
      };
    case "unavailable":
      return { status: 503, text: "Publora no respondió. Tu borrador sigue aprobado y sin programar." };
  }
}

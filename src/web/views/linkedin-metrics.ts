// Fase 5, Métricas (003, historia 3): los números de cada post publicado, el total de la semana y la comparación por
// fórmula de gancho y por tipo de contenido. Leer con Publora no cuesta; con Apify sí (💲) y dice cuánto.
import { formulaById } from "../../domain/studio/hook-formulas.js";
import type { GroupAverage, MetricsSummary } from "../../domain/studio/metrics.js";
import { scheduleLabel } from "../../domain/studio/schedule.js";
import { estimateReaderCost } from "../../domain/studio/studio-apify-cost.js";
import type { Draft, Engager, MetricsReading, Schedule } from "../../domain/studio/types.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";
import { engagersBlock } from "./linkedin-engagers.js";

/** Lo que se guarda en la programación cuando LinkedIn ya no tiene el post. */
export const POST_GONE = "ya no está en LinkedIn";

export interface MetricsInput {
  readonly session: SessionContext;
  readonly week: string;
  readonly posts: readonly {
    readonly draft: Draft;
    readonly schedule: Schedule | undefined;
    readonly pillar: string | null;
    readonly engagers: readonly Engager[];
  }[];
  readonly summary: MetricsSummary;
}

const n = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("en-US"));
const csrf = (session: SessionContext) =>
  html`<input type="hidden" name="_csrf" value="${session.csrfToken}">`;
const titleOf = (d: Draft) => {
  const t = d.content.idea.trim() || d.content.text.trim();
  return t.length > 70 ? `${t.slice(0, 70)}…` : t;
};

function postRow(
  input: MetricsInput,
  post: MetricsInput["posts"][number],
  latest: MetricsReading | null,
): SafeHtml {
  const { draft, schedule } = post;
  const canMeasure = schedule?.postedUrn !== null && schedule?.postedUrn !== undefined;
  const isGone = schedule?.lastError === POST_GONE;
  const formula =
    draft.formulaId === null ? "—" : `${draft.formulaId} ${formulaById(draft.formulaId)?.name ?? ""}`;
  return html`<tr>
    <th scope="row">${
      schedule?.permalink === null || schedule?.permalink === undefined
        ? titleOf(draft)
        : html`<a href="${schedule.permalink}" target="_blank" rel="noopener">${titleOf(draft)}</a>`
    }${isGone ? html` <span class="tag warn">${POST_GONE}</span>` : ""}
      <small>${formula}${post.pillar === null ? "" : ` · ${post.pillar}`}</small></th>
    <td>${n(latest?.impressions)}</td>
    <td>${n(latest?.reactions)}</td>
    <td>${n(latest?.comments)}</td>
    <td>${n(latest?.reshares)}</td>
    <td><small>${latest === null ? "sin medir" : `${scheduleLabel(latest.readAt)} · ${latest.source === "publora" ? "Publora" : "Apify"}`}</small></td>
    <td class="metrics-actions">${
      canMeasure
        ? html`<form method="post" action="/linkedin/drafts/${draft.id}/metrics" class="inline">${csrf(input.session)}
          <button type="submit" class="secondary">Actualizar métricas</button></form>
        <form method="post" action="/linkedin/drafts/${draft.id}/metrics/apify" class="inline">${csrf(input.session)}
          <input type="hidden" name="confirm" value="yes">
          <button type="submit" class="secondary">Con Apify 💲 <small>≈ US$${estimateReaderCost("post", 1).usd.toFixed(2)}</small></button></form>`
        : html`<small class="note">Publicado a mano: sin enlace para medirlo.</small>`
    }</td>
  </tr>`;
}

function comparison(title: string, rows: readonly GroupAverage[], label: (key: string) => string): SafeHtml {
  if (rows.length === 0)
    return html`<h3>${title}</h3><p class="note">Todavía no hay posts medidos con este dato: aparece cuando el post viene de una tarjeta del plan con su fórmula y su tipo de contenido.</p>`;
  return html`<h3>${title}</h3>
    <div class="table-wrap"><table class="metrics-table">
      <thead><tr><th scope="col">${title.replace("Por ", "")}</th><th scope="col">Posts</th><th scope="col">Interacciones promedio</th><th scope="col">Impresiones promedio</th></tr></thead>
      <tbody>${rows.map(
        (r) =>
          html`<tr><th scope="row">${label(r.key)}</th><td>${String(r.posts)}</td><td>${n(r.interactions)}</td><td>${n(r.impressions)}</td></tr>`,
      )}</tbody>
    </table></div>
    <p class="note">Interacciones = reacciones + comentarios + compartidos. Con pocos posts, el promedio orienta pero no decide.</p>`;
}

export function metricsPhase(input: MetricsInput): SafeHtml {
  if (input.posts.length === 0) {
    return html`<p class="note">Todavía no hay posts publicados esta semana. Cuando salgan con Publora, aquí verás sus
      impresiones, reacciones, comentarios y compartidos, y qué fórmula te funciona mejor.</p>`;
  }
  const latest = new Map(input.summary.byPost.map((p) => [p.draftId, p.latest]));
  const w = input.summary.week;
  return html`<p class="note">"Actualizar métricas" lee sin costo las estadísticas de Publora. Si tu plan no las da, "Con Apify" lee reacciones, comentarios y compartidos con tu saldo.</p>
    <div class="table-wrap"><table class="metrics-table">
      <thead><tr><th scope="col">Post</th><th scope="col">Impresiones</th><th scope="col">Reacciones</th><th scope="col">Comentarios</th><th scope="col">Compartidos</th><th scope="col">Leído</th><th scope="col"><span class="visually-hidden">Acciones</span></th></tr></thead>
      <tbody>${input.posts.map((p) => postRow(input, p, latest.get(p.draft.id) ?? null))}</tbody>
      <tfoot><tr><th scope="row">Semana · ${String(w.measured)} ${w.measured === 1 ? "medido" : "medidos"}</th>
        <td>${n(w.impressions)}</td><td>${n(w.reactions)}</td><td>${n(w.comments)}</td><td>${n(w.reshares)}</td><td></td><td></td></tr></tfoot>
    </table></div>
    ${comparison("Por fórmula de gancho", input.summary.byFormula, (key) => `${key} ${formulaById(key)?.name ?? ""}`)}
    ${comparison("Por tipo de contenido", input.summary.byPillar, (key) => key)}
    <h3>Quién interactuó</h3>
    <p class="note">Para cada post publicado con Publora, trae quién reaccionó y comentó, clasificado por su titular. Lo dudoso lo puede clasificar tu IA.</p>
    ${input.posts
      .filter((p) => p.schedule?.postedUrn !== null && p.schedule?.postedUrn !== undefined)
      .map(
        (p) => html`<section class="engagers-post" aria-label="Quién interactuó con ${titleOf(p.draft)}">
        <h4>${titleOf(p.draft)}</h4>
        ${engagersBlock(input.session, p.draft, p.engagers)}
      </section>`,
      )}`;
}

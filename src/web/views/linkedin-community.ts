// Fase 4, Comunidad (003, historia 2). Cuentas del plan, comentar un post, responder comentarios de los posts propios y
// la meta de la semana. Los botones con 💲 gastan saldo (IA o Apify) y dicen cuánto; los que publican lo avisan.

import type { RecentPost } from "../../domain/studio/reader-port.js";
import { estimateReaderCost } from "../../domain/studio/studio-apify-cost.js";
import type { Draft, Interaction, ReceivedComment, TargetAccount } from "../../domain/studio/types.js";
import { scoreComment } from "../../shared/humanizer/comment-score.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";

export interface PublishedPost {
  readonly draft: Draft;
  readonly postUrn: string | null;
  readonly comments: readonly ReceivedComment[];
}

export interface CommunityInput {
  readonly session: SessionContext;
  readonly week: string;
  readonly accounts: readonly TargetAccount[];
  readonly interactions: readonly Interaction[];
  /** La interacción que se está revisando. */
  readonly open: Interaction | undefined;
  readonly published: readonly PublishedPost[];
  readonly prefill: {
    readonly url?: string;
    readonly sourceText?: string;
    readonly account?: number | null;
    readonly recentPosts?: readonly RecentPost[];
  };
  readonly goal: number;
  /** Permiso de publicar, Publora conectado y cuenta elegida. */
  readonly publish: boolean;
}

const GROUP_NAMES: Readonly<Record<TargetAccount["group"], string>> = {
  reach: "Alcance",
  peer: "Colega",
  buyer: "Cliente o reclutador",
};

const usd = (n: number) => `≈ US$${n.toFixed(2)}`;
const csrf = (session: SessionContext) =>
  html`<input type="hidden" name="_csrf" value="${session.csrfToken}">`;
const confirm = html`<input type="hidden" name="confirm" value="yes">`;
const postLink = (urn: string) => `https://www.linkedin.com/feed/update/${urn}/`;
const excerpt = (text: string, max = 220) => (text.length > max ? `${text.slice(0, max)}…` : text);
const done = (i: Interaction) => i.status === "published" || i.status === "done_manual";

function goalBlock(input: CommunityInput): SafeHtml {
  const count = input.interactions.filter(done).length;
  return html`<div class="community-goal">
    <p><strong>${count} de ${input.goal} interacciones</strong> esta semana (comentarios y respuestas).</p>
    <form method="post" action="/linkedin/goal" class="inline">
      ${csrf(input.session)}
      <label for="goal">Meta semanal</label>
      <input id="goal" name="goal" type="number" min="1" max="100" value="${input.goal}">
      <button type="submit" class="secondary">Guardar meta</button>
    </form>
  </div>`;
}

function accountsBlock(input: CommunityInput): SafeHtml {
  if (input.accounts.length === 0) {
    return html`<p class="note">Agrega tus 10 cuentas para interactuar en el plan semanal (Estrategia).</p>`;
  }
  const cost = usd(estimateReaderCost("recentPosts", 10).usd);
  return html`<div class="table-wrap"><table class="community-accounts">
    <thead><tr><th scope="col">Cuenta</th><th scope="col">Grupo</th><th scope="col">Esta semana</th><th scope="col"><span class="visually-hidden">Acción</span></th></tr></thead>
    <tbody>${input.accounts.map((a, i) => {
      const count = input.interactions.filter((x) => x.accountIndex === i && done(x)).length;
      return html`<tr>
        <td>${a.url === null ? a.name : html`<a href="${a.url}" target="_blank" rel="noopener">${a.name}</a>`}</td>
        <td>${GROUP_NAMES[a.group]}</td>
        <td>${count}</td>
        <td>${
          a.url === null
            ? ""
            : html`<form method="post" action="/linkedin/community/account-posts" class="inline">
            ${csrf(input.session)}${confirm}<input type="hidden" name="account" value="${String(i)}">
            <button type="submit" class="secondary">Ver posts 💲 <small>${cost}</small></button></form>`
        }</td>
      </tr>`;
    })}</tbody>
  </table></div>`;
}

function recentPostsBlock(input: CommunityInput): SafeHtml {
  const posts = input.prefill.recentPosts ?? [];
  if (posts.length === 0) return html``;
  return html`<ul class="recent-posts">${posts.map(
    (p) => html`<li>
      <p>${excerpt(p.text)}</p>
      <form method="post" action="/linkedin/community/draft" class="inline">
        ${csrf(input.session)}${confirm}
        <input type="hidden" name="url" value="${p.postUrl}">
        <input type="hidden" name="sourceText" value="${p.text}">
        <input type="hidden" name="account" value="${input.prefill.account === null || input.prefill.account === undefined ? "" : String(input.prefill.account)}">
        <a href="${p.postUrl}" target="_blank" rel="noopener">Abrir</a>
        <button type="submit">Proponer comentarios 💲</button>
      </form>
    </li>`,
  )}</ul>`;
}

function commentForm(input: CommunityInput): SafeHtml {
  const { prefill } = input;
  return html`<form method="post" action="/linkedin/community/draft" class="community-form">
    ${csrf(input.session)}${confirm}
    <label for="community-url">Enlace del post</label>
    <input id="community-url" name="url" type="url" value="${prefill.url ?? ""}" placeholder="https://www.linkedin.com/posts/…" required>
    <label for="community-source">Texto del post <small>pégalo, o tráelo con Apify</small></label>
    <textarea id="community-source" name="sourceText" rows="5" maxlength="3000">${prefill.sourceText ?? ""}</textarea>
    <label for="community-account">Cuenta del plan</label>
    <select id="community-account" name="account">
      <option value="">Ninguna</option>
      ${input.accounts.map(
        (a, i) =>
          html`<option value="${String(i)}" ${prefill.account === i ? "selected" : ""}>${a.name}</option>`,
      )}
    </select>
    <div class="actions">
      <button type="submit">Proponer comentarios 💲</button>
      <button type="submit" class="secondary" formaction="/linkedin/community/fetch-post" formnovalidate>Traer el post 💲 <small>${usd(estimateReaderCost("post", 1).usd)}</small></button>
    </div>
    <p class="note">La IA propone de 1 a 3 comentarios con tu voz; nada se publica hasta que tú lo apruebes.</p>
  </form>`;
}

function editor(input: CommunityInput, i: Interaction): SafeHtml {
  const action = (path: string) => `/linkedin/interactions/${i.id}/${path}`;
  const what = i.kind === "reply" ? "respuesta" : "comentario";
  const score = scoreComment(i.content.text);
  return html`<section class="interaction" aria-labelledby="interaction-title">
    <h3 id="interaction-title">${i.kind === "reply" ? "Responder el comentario" : "Comentar el post"}</h3>
    <blockquote class="foreign">${excerpt(i.content.sourceText, 400)}</blockquote>
    <form method="post" action="${action("publish")}" class="interaction-form">
      ${csrf(input.session)}
      <fieldset><legend>Propuestas de la IA</legend>
        ${i.content.options.map(
          (
            option,
            n,
          ) => html`<label class="option"><input type="radio" name="choice" value="${String(n)}" ${n === 0 ? "checked" : ""}>
            <span>${option}</span><small class="option-score">nota ${scoreComment(option).total}</small></label>`,
        )}
      </fieldset>
      <label for="interaction-text">Tu ${what} <small>edítalo; si lo dejas vacío, se usa la propuesta elegida</small></label>
      <textarea id="interaction-text" name="text" rows="4" maxlength="1250">${i.content.text}</textarea>
      <p class="note">Nota del texto actual: ${score.total}. Para publicarlo debajo de 70, o con Frases de relleno o Huella tipográfica debajo de 55, escribe el motivo.</p>
      <label for="interaction-reason">Motivo, si queda debajo del umbral</label>
      <input id="interaction-reason" name="reason" maxlength="200">
      ${
        input.publish
          ? html`<p class="publish-warning">Al presionar el botón, <strong>se publica en LinkedIn</strong> en el post
            ${i.kind === "reply" ? "como respuesta a ese comentario" : "de esa persona"}.</p>
          <div class="actions">
            ${confirm}
            <button type="submit">Publicar ${what}</button>
          </div>`
          : ""
      }
      <div class="copy-mode">
        <a class="button secondary" href="${postLink(i.targetUrn)}" target="_blank" rel="noopener">Abrir el post en LinkedIn<span class="visually-hidden"> (se abre en otra pestaña)</span></a>
        <button type="submit" class="secondary" formaction="${action("done")}">Ya lo publiqué a mano</button>
      </div>
    </form>
  </section>`;
}

const STATUS_NAMES: Readonly<Record<Interaction["status"], string>> = {
  draft: "por revisar",
  published: "publicado",
  done_manual: "hecho a mano",
  failed: "falló",
};

function interactionsBlock(input: CommunityInput): SafeHtml {
  if (input.interactions.length === 0) return html``;
  return html`<h3>Esta semana</h3><ul class="interactions">${input.interactions.map(
    (
      i,
    ) => html`<li><a href="/linkedin?phase=community&week=${input.week}&interaction=${i.id}">${excerpt(i.content.text, 90)}</a>
      <span class="tag">${i.kind === "reply" ? "respuesta" : "comentario"} · ${STATUS_NAMES[i.status]}</span></li>`,
  )}</ul>`;
}

function publishedBlock(input: CommunityInput): SafeHtml {
  if (input.published.length === 0) {
    return html`<p class="note">Cuando tus posts salgan con Publora, aquí podrás traer sus comentarios y responderlos.</p>`;
  }
  const cost = usd(estimateReaderCost("comments", 100).usd);
  return html`<ul class="own-posts">${input.published.map(
    (p) => html`<li>
      <p><strong>${excerpt(p.draft.content.idea.trim() || p.draft.content.text, 90)}</strong></p>
      ${
        p.postUrn === null
          ? html`<p class="note">Este post no salió con Publora: no tenemos su enlace para traer comentarios.</p>`
          : html`<form method="post" action="/linkedin/drafts/${p.draft.id}/comments" class="inline">
          ${csrf(input.session)}${confirm}
          <button type="submit" class="secondary">Traer comentarios 💲 <small>${cost}</small></button></form>`
      }
      ${
        p.comments.length === 0
          ? ""
          : html`<ul class="received">${p.comments.map(
              (c) => html`<li>
            <p><strong>${c.authorName}</strong> <small>${c.authorHeadline}</small></p>
            <p>${excerpt(c.text, 300)}</p>
            ${
              c.replied
                ? html`<span class="tag">respondido</span>`
                : html`<form method="post" action="/linkedin/received/${c.id}/reply" class="inline">
              ${csrf(input.session)}${confirm}
              <button type="submit" class="secondary">Proponer respuesta 💲</button></form>`
            }
          </li>`,
            )}</ul>`
      }
    </li>`,
  )}</ul>`;
}

export function communityPhase(input: CommunityInput): SafeHtml {
  const open = input.open?.status === "draft" || input.open?.status === "failed" ? input.open : undefined;
  return html`${goalBlock(input)}
    ${open === undefined ? "" : editor(input, open)}
    <h3>Cuentas del plan</h3>
    ${accountsBlock(input)}
    ${recentPostsBlock(input)}
    <h3>Comentar un post</h3>
    ${commentForm(input)}
    ${interactionsBlock(input)}
    <h3>Comentarios en tus posts</h3>
    ${publishedBlock(input)}`;
}

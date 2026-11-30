import { AI_PROVIDER_NAMES, type AiProvider } from "../../domain/ranking-provider.js";
import type { PublishingAccount } from "../../domain/studio/publishing-port.js";
import type { ConnectionInfo, ConnectionTool } from "../../storage/repositories/connections.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";
import { page } from "./layout.js";

export const CONNECT_MESSAGES: Readonly<Record<string, string>> = {
  sheets_cancelled: "Cancelaste la conexión con Google Sheets; sigue sin conectar.",
  sheets_expired: "La autorización de Google tardó demasiado o ya se había usado. Vuelve a intentarlo.",
  sheets_error: "Google no entregó el permiso para crear hojas. Vuelve a intentarlo.",
};

const TOOLS: readonly { tool: ConnectionTool; name: string; purpose: string }[] = [
  {
    tool: "google_sheets",
    name: "Google Sheets",
    purpose: "Exportar resultados a hojas nuevas en tu cuenta.",
  },
  { tool: "apify", name: "Apify", purpose: "Buscar en OCC, LinkedIn e Indeed con tu token de Apify." },
  { tool: "ai_anthropic", name: AI_PROVIDER_NAMES.anthropic, purpose: "Ranking de vacantes contra tu CV." },
  { tool: "ai_openai", name: AI_PROVIDER_NAMES.openai, purpose: "Ranking de vacantes contra tu CV." },
  { tool: "ai_gemini", name: AI_PROVIDER_NAMES.gemini, purpose: "Ranking de vacantes contra tu CV." },
  {
    tool: "ai_openrouter",
    name: AI_PROVIDER_NAMES.openrouter,
    purpose: "Ranking y estudio con el modelo que tú elijas, solo en servidores que no guardan tus datos.",
  },
];

function statusText(info: ConnectionInfo | undefined): string {
  if (info === undefined) return "Sin conectar";
  if (info.status === "expired") return "Caducada";
  return `Conectada${info.hint === null ? "" : ` · termina en ${info.hint}`}`;
}

function csrf(session: SessionContext): SafeHtml {
  return html`<input type="hidden" name="_csrf" value="${session.csrfToken}">`;
}

function connectControl(
  session: SessionContext,
  tool: ConnectionTool,
  info: ConnectionInfo | undefined,
): SafeHtml {
  const label = info === undefined ? "Conectar" : "Reconectar";
  if (tool === "google_sheets") {
    return info?.status === "connected"
      ? html``
      : html`<a class="button" href="/connect/google/start">${label}</a>`;
  }
  if (info?.status === "connected") return tool === "ai_openrouter" ? modelForm(session, info) : html``;
  const action =
    tool === "apify"
      ? "/connect/apify"
      : tool === "publora"
        ? "/connect/publora"
        : `/connect/ai/${tool.replace(/^ai_/, "")}`;
  const field = tool === "apify" ? "token" : "key";
  return html`<form method="post" action="${action}" class="inline">
    ${csrf(session)}
    <label>${tool === "apify" ? "Token de API" : tool === "publora" ? "Llave de API de Publora" : "Llave de API"}
      <input type="password" name="${field}" autocomplete="off" required></label>
    ${
      tool === "ai_openrouter"
        ? html`<label>Modelo (autor/modelo)
      <input type="text" name="model" autocomplete="off" spellcheck="false" maxlength="100" required
        value="${info?.model ?? ""}"></label>`
        : ""
    }
    <button type="submit">${label}</button>
  </form>`;
}

/** 004 FR-004: el modelo de OpenRouter y cómo cambiarlo sin volver a pegar la llave. */
function modelForm(session: SessionContext, info: ConnectionInfo): SafeHtml {
  const model = info.model ?? "";
  return html`<form method="post" action="/connect/ai/openrouter/model" class="inline">
    ${csrf(session)}
    <label>Cambiar modelo
      <input type="text" name="model" value="${model}" autocomplete="off" spellcheck="false" maxlength="100" required></label>
    <button type="submit" class="secondary">Guardar modelo</button>
  </form>`;
}

/** Guía para sacar la llave; Google Sheets no la necesita porque se conecta iniciando sesión con Google. */
function guideLink(entry: { readonly tool: ConnectionTool; readonly name: string }): SafeHtml {
  if (entry.tool === "google_sheets" || entry.tool === "publora") return html``;
  const slug = entry.tool.replace(/^ai_/, "");
  return html`<a class="button secondary" href="/connect/guide/${slug}" target="_blank" rel="noopener">Ver guía<span class="visually-hidden"> de ${entry.name} (se abre en otra pestaña)</span></a>`;
}

function toolCard(
  session: SessionContext,
  entry: { readonly tool: ConnectionTool; readonly name: string; readonly purpose: string },
  info: ConnectionInfo | undefined,
): SafeHtml {
  return html`<li class="tool">
    <div><strong>${entry.name}</strong> <span class="tag ${info?.status === "expired" ? "warn" : ""}">${statusText(info)}</span>
      <p>${entry.purpose}</p>
      ${info?.model ? html`<p>Modelo: <code>${info.model}</code></p>` : ""}</div>
    ${connectControl(session, entry.tool, info)}
    ${guideLink(entry)}
    ${
      info === undefined
        ? ""
        : html`<form method="post" action="/connect/${entry.tool}/disconnect" class="inline">
          ${csrf(session)}<button type="submit" class="secondary">Desconectar</button></form>`
    }
  </li>`;
}

export interface PubloraPanel {
  /** Las cuentas de LinkedIn de la llave, mientras no haya una elegida. */
  readonly accounts: readonly PublishingAccount[];
  readonly chosenName: string | null;
}

const PUBLORA_ENTRY = {
  tool: "publora" as const,
  name: "Publora",
  purpose: "Programar tus posts aprobados y publicar comentarios en LinkedIn (permiso Publicar en LinkedIn).",
};

/** La cuenta de LinkedIn que usa el estudio, o la lista para elegirla (FR-002). */
function publoraAccount(
  session: SessionContext,
  panel: PubloraPanel,
  info: ConnectionInfo | undefined,
): SafeHtml {
  if (info?.status !== "connected") return html``;
  if (panel.chosenName !== null)
    return html`<p class="note">Publica como <strong>${panel.chosenName}</strong>.</p>`;
  if (panel.accounts.length === 0) return html``;
  return html`<form method="post" action="/connect/publora/account" class="preferred">
    ${csrf(session)}
    <fieldset><legend>¿Con qué cuenta de LinkedIn publica el estudio?</legend>
      ${panel.accounts.map(
        (a, i) =>
          html`<label><input type="radio" name="platformId" value="${a.platformId}" ${i === 0 ? "checked" : ""}> ${a.name}</label>`,
      )}
    </fieldset>
    <button type="submit">Usar esta cuenta</button>
  </form>`;
}

function preferredForm(session: SessionContext, connections: readonly ConnectionInfo[]): SafeHtml {
  const ais = connections.filter((c) => c.tool.startsWith("ai_") && c.status === "connected");
  if (ais.length < 2) return html``;
  return html`<form method="post" action="/connect/ai/preferred" class="preferred">
    ${csrf(session)}
    <fieldset><legend>Proveedor para el ranking</legend>
      ${ais.map((c) => {
        const provider = c.tool.replace(/^ai_/, "") as AiProvider;
        return html`<label><input type="radio" name="provider" value="${provider}" ${c.preferred ? "checked" : ""}>
          ${AI_PROVIDER_NAMES[provider]}</label>`;
      })}
    </fieldset>
    <button type="submit">Usar este proveedor</button>
  </form>`;
}

export function connectPage(
  session: SessionContext,
  connections: readonly ConnectionInfo[],
  message?: string,
  publora?: PubloraPanel,
): SafeHtml {
  const byTool = new Map(connections.map((c) => [c.tool, c]));
  const publoraInfo = byTool.get("publora");
  return page(
    "Conectar",
    session,
    html`<h1>Conectar</h1>
    <p>Conecta las herramientas que usan los portales, la exportación y el ranking. Tus llaves se guardan
    cifradas y nunca se muestran completas; el costo de cada servicio corre por tu cuenta.</p>
    ${message === undefined ? "" : html`<p class="alert" role="alert">${message}</p>`}
    <ul class="tools">${TOOLS.map((t) => toolCard(session, t, byTool.get(t.tool)))}
      ${publora === undefined ? "" : toolCard(session, PUBLORA_ENTRY, publoraInfo)}</ul>
    ${publora === undefined ? "" : publoraAccount(session, publora, publoraInfo)}
    ${preferredForm(session, connections)}`,
    { current: "connect" },
  );
}

// Guías de Conectar: cómo sacar la llave de cada herramienta, con los pasos y enlaces de las fuentes oficiales
// (revisadas el 2026-11-28: docs.apify.com, apify.com/pricing, platform.claude.com/docs, support.claude.com,
// aistudio.google.com/docs, help.openai.com y developers.openai.com; openrouter.ai/docs el 2026-11-30).

import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";
import { page } from "./layout.js";

/** Lo que muestra el dibujo de una pantalla: la dirección, por dónde se llega y el botón que se presiona. */
interface Screen {
  readonly url: string;
  readonly path: readonly string[];
  readonly button: string;
}

interface Step {
  readonly text: SafeHtml;
  readonly screen?: Screen;
}

export interface Guide {
  readonly slug: string;
  readonly name: string;
  /** Cómo se llama el campo en Conectar. */
  readonly field: string;
  readonly purpose: string;
  readonly cost: SafeHtml;
  readonly steps: readonly Step[];
  readonly troubles: readonly { readonly problem: string; readonly fix: SafeHtml }[];
  readonly revoke: SafeHtml;
}

/** Enlace a un sitio externo: abre en otra pestaña y no manda la página de origen. */
function out(href: string, label: string): SafeHtml {
  return html`<a href="${href}" target="_blank" rel="noopener noreferrer">${label}<span class="visually-hidden"> (se abre en otra pestaña)</span></a>`;
}

export const GUIDES: readonly Guide[] = [
  {
    slug: "apify",
    name: "Apify",
    field: "Token de API",
    purpose: "Con Apify el sitio busca en OCC, LinkedIn e Indeed usando tu propia cuenta.",
    cost: html`El plan <strong>Free</strong> de Apify no pide tarjeta e incluye <strong>US$5 de uso al mes</strong>.
      Si los gastas, Apify detiene el uso hasta el siguiente mes. Antes de cada búsqueda el sitio te dice
      cuánto costará aproximadamente.`,
    steps: [
      {
        text: html`Entra a ${out("https://console.apify.com/", "Apify Console")} y crea tu cuenta o inicia sesión.`,
      },
      {
        text: html`Ve a ${out("https://console.apify.com/settings/integrations", "Settings › API & Integrations")}.`,
        screen: {
          url: "console.apify.com/settings/integrations",
          path: ["Settings", "API & Integrations", "Personal API tokens"],
          button: "Create a new token",
        },
      },
      {
        text: html`En <strong>Personal API tokens</strong> presiona <strong>Create a new token</strong>, escribe una
          descripción (por ejemplo «Búsqueda de empleo») y presiona <strong>Create</strong>.`,
      },
      {
        text: html`Copia el token y presiona <strong>Done</strong>. Apify lo muestra <strong>una sola vez</strong>:
          después solo verás una parte.`,
      },
    ],
    troubles: [
      {
        problem: "«Apify no aceptó ese token»",
        fix: html`Revisa que copiaste el token completo, sin espacios. Si lo perdiste, crea uno nuevo.`,
      },
      {
        problem: "La búsqueda en OCC, LinkedIn o Indeed falla por saldo",
        fix: html`Ya usaste los US$5 del mes. Revisa tu consumo en Apify Console o espera al siguiente mes.`,
      },
    ],
    revoke: html`Si crees que alguien vio tu token, crea uno nuevo en
      ${out("https://console.apify.com/settings/integrations", "API & Integrations")}, conéctalo aquí y borra el anterior.`,
  },
  {
    slug: "anthropic",
    name: "Claude (Anthropic)",
    field: "Llave de API",
    purpose: "Claude compara cada vacante con tu CV y le pone un puntaje.",
    cost: html`La API de Claude <strong>funciona con créditos prepagados</strong>: hay que comprarlos antes de usarla,
      aunque ya pagues Claude en el chat. Los créditos vencen un año después de comprarlos.`,
    steps: [
      {
        text: html`Entra a la ${out("https://platform.claude.com/", "Claude Console")} y crea tu cuenta o inicia sesión.`,
      },
      {
        text: html`Ve a ${out("https://platform.claude.com/settings/billing", "Billing")}, presiona
          <strong>Buy credits</strong> y compra créditos. Sin saldo, la llave es válida pero el ranking falla.`,
        screen: {
          url: "platform.claude.com/settings/billing",
          path: ["Settings", "Billing"],
          button: "Buy credits",
        },
      },
      {
        text: html`Ve a ${out("https://platform.claude.com/settings/keys", "API keys")} y presiona
          <strong>Create key</strong>. Ponle un nombre (por ejemplo «Búsqueda de empleo») y una fecha de vencimiento.`,
        screen: {
          url: "platform.claude.com/settings/keys",
          path: ["Settings", "API keys"],
          button: "Create key",
        },
      },
      {
        text: html`Copia la llave: empieza con <code>sk-ant-</code>. La consola la muestra <strong>una sola vez</strong>.`,
      },
    ],
    troubles: [
      {
        problem: "«Tu cuenta de Claude no tiene saldo o cuota disponible»",
        fix: html`Compra créditos en ${out("https://platform.claude.com/settings/billing", "Billing")} y recalcula el ranking.`,
      },
      {
        problem: "«Claude rechazó tu llave de API»",
        fix: html`La llave se borró o venció. Crea una nueva y conéctala otra vez.`,
      },
    ],
    revoke: html`Si perdiste la llave o alguien la vio, crea una nueva en
      ${out("https://platform.claude.com/settings/keys", "API keys")}, conéctala aquí y desactiva la anterior.`,
  },
  {
    slug: "openai",
    name: "ChatGPT (OpenAI)",
    field: "Llave de API",
    purpose: "ChatGPT compara cada vacante con tu CV y le pone un puntaje.",
    cost: html`La API de OpenAI <strong>funciona con saldo prepagado</strong>, aparte de la suscripción de ChatGPT.
      La compra mínima es de <strong>US$5</strong>. El saldo vence un año después de comprarlo.`,
    steps: [
      {
        text: html`Entra a ${out("https://platform.openai.com/", "OpenAI Platform")} y crea tu cuenta o inicia sesión.`,
      },
      {
        text: html`Ve a ${out("https://platform.openai.com/account/billing", "Billing")}, presiona
          <strong>Add payment details</strong> y elige cuánto saldo comprar. La recarga automática
          (<strong>auto-reload</strong>) viene encendida: apágala antes de confirmar si prefieres controlar el gasto.`,
        screen: {
          url: "platform.openai.com/account/billing",
          path: ["Billing"],
          button: "Add payment details",
        },
      },
      {
        text: html`Ve a ${out("https://platform.openai.com/api-keys", "API keys")} y crea una llave nueva con un nombre
          que reconozcas (por ejemplo «Búsqueda de empleo»).`,
      },
      {
        text: html`Copia la llave. OpenAI la muestra <strong>una sola vez</strong>; si la pierdes, crea otra.`,
      },
    ],
    troubles: [
      {
        problem: "«Tu cuenta de ChatGPT no tiene saldo o cuota disponible»",
        fix: html`Se acabó el saldo. En ${out("https://platform.openai.com/account/billing", "Billing")} presiona
          <strong>Buy credits</strong> o <strong>Add to credit balance</strong>.`,
      },
      {
        problem: "«ChatGPT rechazó tu llave de API»",
        fix: html`La llave se borró. Crea una nueva y conéctala otra vez.`,
      },
    ],
    revoke: html`Para borrar una llave, presiona el ícono de bote de basura junto a ella en
      ${out("https://platform.openai.com/api-keys", "API keys")}. Una llave borrada ya no funciona.`,
  },
  {
    slug: "gemini",
    name: "Gemini (Google)",
    field: "Llave de API",
    purpose: "Gemini compara cada vacante con tu CV y le pone un puntaje.",
    cost: html`Gemini tiene un <strong>nivel gratuito</strong> con límites de uso. Cuando Google está muy ocupado,
      el nivel gratuito a veces no responde; el sitio reintenta solo. Si necesitas más, activa la facturación
      (prepago mínimo de <strong>US$5</strong>).`,
    steps: [
      {
        text: html`Entra a ${out("https://aistudio.google.com/", "Google AI Studio")} con tu cuenta de Google y
          acepta los términos de servicio.`,
      },
      {
        text: html`Ve a ${out("https://aistudio.google.com/api-keys", "API keys")} y presiona
          <strong>Create API key</strong>.`,
        screen: {
          url: "aistudio.google.com/api-keys",
          path: ["API keys"],
          button: "Create API key",
        },
      },
      { text: html`Copia la llave y guárdala en un lugar seguro.` },
      {
        text: html`Opcional, para más uso: en la página de proyectos busca tu proyecto y presiona
          <strong>Set up billing</strong> en la columna <strong>Billing Tier</strong>. Más detalles en
          ${out("https://aistudio.google.com/billing", "AI Studio Billing")}.`,
        screen: {
          url: "aistudio.google.com/billing",
          path: ["Projects", "Billing Tier"],
          button: "Set up billing",
        },
      },
    ],
    troubles: [
      {
        problem: "«Tu cuenta de Gemini no tiene saldo o cuota disponible»",
        fix: html`Llegaste al límite del nivel gratuito. Espera (el límite se renueva) o activa la facturación.`,
      },
      {
        problem: "«Gemini no respondió»",
        fix: html`Google estaba saturado. Espera unos minutos y presiona «Recalcular ranking».`,
      },
    ],
    revoke: html`Si alguien vio tu llave, crea una nueva en ${out("https://aistudio.google.com/api-keys", "API keys")},
      conéctala aquí y borra la anterior.`,
  },
  {
    slug: "openrouter",
    name: "OpenRouter",
    field: "Llave de API y modelo",
    purpose:
      "Con una sola llave de OpenRouter usas el modelo que tú elijas para el ranking y el estudio de LinkedIn. El portal solo manda tus datos a servidores que no los guardan ni entrenan con ellos.",
    cost: html`OpenRouter <strong>funciona con saldo prepagado</strong>: cada petición se cobra según el modelo que
      elijas, y el precio de cada uno aparece en su página. Los modelos gratuitos (los que terminan en
      <code>:free</code>) no se aceptan, porque pueden guardar lo que envías.`,
    steps: [
      {
        text: html`Entra a ${out("https://openrouter.ai/", "OpenRouter")} y crea tu cuenta o inicia sesión.`,
      },
      {
        text: html`Ve a ${out("https://openrouter.ai/settings/credits", "Credits")} y carga saldo.`,
      },
      {
        text: html`Ve a ${out("https://openrouter.ai/settings/privacy", "Privacy")} y deja apagado que los proveedores
          entrenen con tus datos. El portal ya lo exige en cada petición; así tu cuenta tampoco lo permite.`,
      },
      {
        text: html`Ve a ${out("https://openrouter.ai/settings/keys", "API Keys")}, crea una llave con un nombre que
          reconozcas (por ejemplo «Búsqueda de empleo») y cópiala. OpenRouter la muestra <strong>una sola vez</strong>.`,
      },
      {
        text: html`En ${out("https://openrouter.ai/models", "Models")} elige un modelo de pago que acepte archivos
          (filtro de entrada <strong>File</strong>) y respuestas estructuradas (<strong>structured outputs</strong>).
          Copia su identificador, que tiene la forma <code>autor/modelo</code>, y escríbelo en Conectar junto a la
          llave.`,
      },
    ],
    troubles: [
      {
        problem: "«Ese modelo no lee PDF por sí mismo»",
        fix: html`El portal no manda tu CV por lectores intermedios. Elige un modelo con entrada de archivos.`,
      },
      {
        problem: "«Ese modelo no tiene servidores que cumplan la privacidad del portal»",
        fix: html`Ningún servidor de ese modelo promete no guardar tus datos. Elige otro; los de los proveedores
          grandes suelen tener uno.`,
      },
      {
        problem: "«Tu cuenta de OpenRouter no tiene saldo o cuota disponible»",
        fix: html`Se acabó el saldo o llegaste al tope de gasto de la llave. Carga saldo en
          ${out("https://openrouter.ai/settings/credits", "Credits")} o sube el tope de la llave.`,
      },
    ],
    revoke: html`Para desactivar una llave, bórrala en ${out("https://openrouter.ai/settings/keys", "API Keys")}.
      Una llave borrada ya no funciona.`,
  },
];

export function guideFor(slug: string): Guide | undefined {
  return GUIDES.find((g) => g.slug === slug);
}

/** Dibujo de una ventana del navegador: no es una captura, solo muestra dónde está cada cosa. */
function screenSketch(screen: Screen): SafeHtml {
  return html`<figure class="screen">
    <div class="screen-window" aria-hidden="true">
      <div class="screen-bar"><span class="screen-dots"></span><span class="screen-url">${screen.url}</span></div>
      <div class="screen-body">
        <p class="screen-path">${screen.path.map((p, i) => html`${i > 0 ? html`<span>›</span>` : ""}${p}`)}</p>
        <span class="screen-button">${screen.button}</span>
      </div>
    </div>
    <figcaption>En <code>${screen.url}</code>: ${screen.path.join(" › ")} → «${screen.button}».</figcaption>
  </figure>`;
}

export function guidePage(session: SessionContext, guide: Guide): SafeHtml {
  return page(
    `Guía de ${guide.name}`,
    session,
    html`<p><a href="/connect">← Volver a Conectar</a></p>
    <article class="guide">
      <h1>Cómo conectar ${guide.name}</h1>
      <p class="guide-lead">${guide.purpose}</p>
      <section class="guide-cost" aria-labelledby="guide-cost">
        <h2 id="guide-cost">Antes de empezar</h2>
        <p>${guide.cost}</p>
      </section>
      <h2>Pasos</h2>
      <ol class="guide-steps">
        ${guide.steps.map(
          (s) => html`<li><p>${s.text}</p>${s.screen === undefined ? "" : screenSketch(s.screen)}</li>`,
        )}
        <li><p>Regresa a <a href="/connect">Conectar</a>, pega la llave en <strong>${guide.field}</strong> de
          ${guide.name} y presiona <strong>Conectar</strong>. El sitio revisa que la llave funcione antes de guardarla.</p></li>
      </ol>
      <h2>Si algo falla</h2>
      <dl class="guide-troubles">
        ${guide.troubles.map((t) => html`<dt>${t.problem}</dt><dd>${t.fix}</dd>`)}
      </dl>
      <h2>Cuida tu llave</h2>
      <p>Es como una contraseña: no la compartas ni la pegues en correos o chats. El sitio la guarda cifrada y
        solo muestra sus últimos caracteres.</p>
      <p>${guide.revoke}</p>
    </article>`,
    { current: "connect" },
  );
}

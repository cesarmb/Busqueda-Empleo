// Textos de consentimiento por proveedor (FR-017d1, FR-017e). Cambiar un texto exige cambiar su versión:
// la versión aceptada queda registrada en cv_consents (FR-017g).
import type { AiProvider } from "../../domain/ranking-provider.js";

export interface ConsentText {
  readonly version: string;
  readonly text: string;
}

const COMMON = `Qué se envía: tu CV en PDF y los datos de las vacantes de la búsqueda (puesto, empresa, modalidad, ubicación,
sueldo, fecha, inglés, postulantes y la descripción cuando se leyó). Para qué: solo para calcular el ranking
de tus búsquedas (puntaje y razones). Se usa tu propia llave de API, así que el costo corre por tu cuenta con
el proveedor. El sitio no sube tu CV como archivo al proveedor: va dentro de cada petición. Puedes retirar
este consentimiento cuando quieras; a partir de ahí no se envía tu CV y tus búsquedas se muestran sin ranking.`;

export const CONSENT_TEXTS: Readonly<Record<AiProvider, ConsentText>> = {
  anthropic: {
    version: "2026-11-27.1",
    text: `Autorizo enviar mi CV y las vacantes a Anthropic (Claude) para calcular el ranking. ${COMMON}
Retención: la API comercial de Anthropic no entrena con tus datos por defecto, pero puede guardar las peticiones
unos días para revisar abusos; los detalles dependen de los términos de tu cuenta con Anthropic.`,
  },
  openai: {
    version: "2026-11-27.1",
    text: `Autorizo enviar mi CV y las vacantes a OpenAI (ChatGPT) para calcular el ranking. ${COMMON}
Retención: el sitio pide a OpenAI que no guarde la respuesta (store: false). La API de OpenAI no entrena con tus
datos por defecto, pero puede retener las peticiones unos días para revisar abusos, según los términos de tu
cuenta.`,
  },
  gemini: {
    version: "2026-11-27.1",
    text: `Autorizo enviar mi CV y las vacantes a Google (Gemini) para calcular el ranking. ${COMMON}
Retención: depende de tu plan. En los planes de pago, Google no usa tus datos para mejorar sus modelos, aunque
puede guardarlos un tiempo para revisar abusos. Atención: en el plan gratuito de Gemini, Google puede usar lo
que envías (incluido tu CV) para mejorar sus productos.`,
  },
};

// Consentimiento del estudio de LinkedIn por proveedor (002, FR-015a). Es distinto del del ranking: cubre otros
// datos y otro uso. Cambiar un texto exige cambiar su versión, que queda registrada al aceptarlo.
import type { AiProvider } from "../../domain/ranking-provider.js";
import type { ConsentText } from "./consent-texts.js";

const COMMON = `Qué se envía: tu perfil de voz, las historias de tu Story Bank que el borrador use, tu idea y el borrador
en el que trabajas, más las preguntas y respuestas de la entrevista. Para qué: solo para escribir tus borradores de
LinkedIn y para hacerte preguntas sobre tu carrera, y solo cuando presionas "Generar" o "Siguiente pregunta". Se usa
tu propia llave de API, así que el costo corre por tu cuenta con el proveedor. El sitio no publica nada en LinkedIn.
Puedes retirar este consentimiento cuando quieras sin afectar al del ranking; a partir de ahí no se envía nada de lo
anterior y puedes seguir escribiendo a mano.`;

export const STUDIO_CONSENT_TEXTS: Readonly<Record<AiProvider, ConsentText>> = {
  anthropic: {
    version: "2026-11-29.1",
    text: `Autorizo enviar mi voz, mis historias y mis borradores a Anthropic (Claude) para el estudio de LinkedIn.
${COMMON} Retención: la API comercial de Anthropic no entrena con tus datos por defecto, pero puede guardar las
peticiones unos días para revisar abusos, según los términos de tu cuenta.`,
  },
  openai: {
    version: "2026-11-29.1",
    text: `Autorizo enviar mi voz, mis historias y mis borradores a OpenAI (ChatGPT) para el estudio de LinkedIn.
${COMMON} Retención: el sitio pide a OpenAI que no guarde la respuesta (store: false). La API no entrena con tus
datos por defecto, pero puede retener las peticiones unos días para revisar abusos, según los términos de tu cuenta.`,
  },
  gemini: {
    version: "2026-11-29.1",
    text: `Autorizo enviar mi voz, mis historias y mis borradores a Google (Gemini) para el estudio de LinkedIn.
${COMMON} Retención: en los planes de pago, Google no usa tus datos para mejorar sus modelos, aunque puede guardarlos
un tiempo para revisar abusos. Atención: en el plan gratuito de Gemini, Google puede usar lo que envías para mejorar
sus productos.`,
  },
};

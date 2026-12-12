// Consentimiento del estudio de LinkedIn por proveedor (002, FR-015a). Es distinto del del ranking: cubre otros
// datos y otro uso. Cambiar un texto exige cambiar su versión, que queda registrada al aceptarlo; una aceptación de
// otra versión ya no vale (003, FR-026a). La 006 suma el perfil pegado (research R6).
import type { AiProvider } from "../../domain/ranking-provider.js";
import type { ConsentText } from "./consent-texts.js";

const COMMON = `Qué se envía: tu perfil de voz, las historias de tu Story Bank que el borrador use, tu idea y el borrador
en el que trabajas, más las preguntas y respuestas de la entrevista. Para redactar comentarios y respuestas también se
envía el texto del post o del comentario de otra persona al que respondes, y para clasificar a quienes interactuaron
con tus posts, su titular y su empresa (nunca su perfil completo). Para calificar y mejorar tu perfil se envían
las secciones de tu perfil de LinkedIn que pegues y el puesto que buscas. Para qué: solo para escribir tus borradores, tus
comentarios y tus respuestas de LinkedIn, hacerte preguntas sobre tu carrera, clasificar a quienes interactuaron y
calificar tu perfil y proponerte cambios, y solo cuando presionas un botón marcado con 💲. Se usa tu propia llave de API, así que el costo corre por tu cuenta con
el proveedor. La IA no publica nada ni cambia tu perfil: solo se publica lo que tú apruebas. Puedes retirar este consentimiento cuando
quieras sin afectar al del ranking; a partir de ahí no se envía nada de lo anterior y puedes seguir escribiendo a mano.`;

export const STUDIO_CONSENT_TEXTS: Readonly<Record<AiProvider, ConsentText>> = {
  anthropic: {
    version: "2026-12-11.1",
    text: `Autorizo enviar mi voz, mis historias y mis borradores a Anthropic (Claude) para el estudio de LinkedIn.
${COMMON} Retención: la API comercial de Anthropic no entrena con tus datos por defecto, pero puede guardar las
peticiones unos días para revisar abusos, según los términos de tu cuenta.`,
  },
  openai: {
    version: "2026-12-11.1",
    text: `Autorizo enviar mi voz, mis historias y mis borradores a OpenAI (ChatGPT) para el estudio de LinkedIn.
${COMMON} Retención: el sitio pide a OpenAI que no guarde la respuesta (store: false). La API no entrena con tus
datos por defecto, pero puede retener las peticiones unos días para revisar abusos, según los términos de tu cuenta.`,
  },
  gemini: {
    version: "2026-12-11.1",
    text: `Autorizo enviar mi voz, mis historias y mis borradores a Google (Gemini) para el estudio de LinkedIn.
${COMMON} Retención: en los planes de pago, Google no usa tus datos para mejorar sus modelos, aunque puede guardarlos
un tiempo para revisar abusos. Atención: en el plan gratuito de Gemini, Google puede usar lo que envías para mejorar
sus productos.`,
  },
  openrouter: {
    version: "2026-12-11.1",
    text: `Autorizo enviar mi voz, mis historias y mis borradores a OpenRouter para el estudio de LinkedIn.
${COMMON} Cómo viaja: OpenRouter recibe cada petición y la reenvía al proveedor del modelo que elegiste en Conectar.
Retención: el portal exige en cada petición servidores que no guardan tus datos, ni siquiera unos días para revisar
abusos, y que no entrenan con ellos; si OpenRouter no encuentra uno así o el portal no puede confirmarlo, no se
envía nada. OpenRouter puede guardar datos de uso (cuántos tokens y cuánto costó), sin el contenido.`,
  },
};

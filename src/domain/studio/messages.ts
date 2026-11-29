// Mensajes para la persona cuando la IA del estudio falla (002, caso borde): el mismo tipo de aviso que en el
// ranking, pero sobre el borrador. Nunca se pierde lo que estaba escrito.
import { AI_PROVIDER_NAMES, type AiProvider, type RankingError } from "../ranking-provider.js";

export function studioErrorMessage(provider: AiProvider, error: RankingError): string {
  const name = AI_PROVIDER_NAMES[provider];
  const kept = "Tu idea y tu texto siguen guardados.";
  switch (error) {
    case "invalid_key":
      return `${name} rechazó tu llave de API. Vuelve a conectarla en Conectar e intenta de nuevo. ${kept}`;
    case "no_credit":
      return `Tu cuenta de ${name} no tiene saldo o cuota disponible. Revisa tu cuenta e intenta de nuevo. ${kept}`;
    case "refused":
      return `${name} se negó a escribir este borrador. Prueba con otra idea. ${kept}`;
    case "unavailable":
      return `${name} no respondió. Intenta de nuevo en unos minutos. ${kept}`;
    case "model_unavailable":
      return `${name} ya no ofrece el modelo que usa el sitio. Avisa al administrador para que lo actualice. ${kept}`;
    case "invalid_output":
      return `${name} devolvió un borrador incompleto o inválido. Intenta de nuevo. ${kept}`;
  }
}

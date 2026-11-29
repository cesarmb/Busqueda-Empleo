// Frases de relleno típicas de texto generado en español. Lista propia de este proyecto (constitución 1.1.0):
// no copia ninguna lista de terceros. Se puede ampliar; cada entrada lleva motivo y sugerencia.
import type { LexiconEntry } from "./types.js";

const FILLER = "Frase de relleno típica de texto generado";
const HYPE = "Palabra inflada que suena a anuncio";
const FRAME = "Marco vacío: anuncia en vez de decir";
const CUT = "Quítala y empieza por el dato o el ejemplo.";
const PLAIN = "Usa una palabra simple o di qué pasó exactamente.";

const entry = (pattern: string, reason: string, suggestion: string): LexiconEntry => ({
  pattern,
  reason,
  suggestion,
});

export const LEXICON_ES: readonly LexiconEntry[] = [
  entry("en el mundo actual", FILLER, CUT),
  entry("en el mundo de hoy", FILLER, CUT),
  entry("en la actualidad", FILLER, CUT),
  entry("hoy en día", FILLER, CUT),
  entry("en un mundo cada vez más", FILLER, CUT),
  entry("en la era digital", FILLER, CUT),
  entry("sin lugar a dudas", FILLER, CUT),
  entry("sin duda alguna", FILLER, CUT),
  entry("cabe destacar", FRAME, CUT),
  entry("cabe mencionar", FRAME, CUT),
  entry("cabe señalar", FRAME, CUT),
  entry("vale la pena mencionar", FRAME, CUT),
  entry("es importante (?:destacar|señalar|mencionar|recordar|tener en cuenta)", FRAME, CUT),
  entry("es crucial", HYPE, "Explica la consecuencia concreta en lugar de calificarla."),
  entry("es fundamental", HYPE, "Explica la consecuencia concreta en lugar de calificarla."),
  entry("es esencial", HYPE, "Explica la consecuencia concreta en lugar de calificarla."),
  entry("es clave", HYPE, "Explica la consecuencia concreta en lugar de calificarla."),
  entry("juega un papel (?:fundamental|crucial|clave|importante)", HYPE, PLAIN),
  entry("en este sentido", FILLER, CUT),
  entry("en definitiva", FILLER, CUT),
  entry("en conclusión", FILLER, "Cierra con tu opinión o una pregunta, sin anunciarlo."),
  entry("en resumen", FILLER, "Cierra con tu opinión o una pregunta, sin anunciarlo."),
  entry("dicho esto", FILLER, CUT),
  entry("la clave está en", FRAME, "Di directamente qué hiciste."),
  entry("el secreto está en", FRAME, "Di directamente qué hiciste."),
  entry("no se trata solo de", FRAME, "Afirma lo que sí es, con un ejemplo."),
  entry("(?:este|un|mi) viaje", HYPE, "Llámalo por su nombre: el proyecto, el año, el cambio de trabajo."),
  entry("potenciar", HYPE, PLAIN),
  entry("sinergias?", HYPE, PLAIN),
  entry("apalancar", HYPE, PLAIN),
  entry("desbloquear (?:tu|su|el) potencial", HYPE, PLAIN),
  entry("empoderar", HYPE, PLAIN),
  entry("transformador(?:a|es|as)?", HYPE, PLAIN),
  entry("revolucionari[oa]s?", HYPE, PLAIN),
  entry("disruptiv[oa]s?", HYPE, PLAIN),
  entry("cambio de paradigma", HYPE, PLAIN),
  entry("ecosistema", HYPE, PLAIN),
  entry("panorama actual", FILLER, CUT),
  entry("navegar (?:por )?(?:los|las|el|la) (?:desafíos|retos|cambios|complejidades)", HYPE, PLAIN),
  entry("un antes y un después", HYPE, "Di qué cambió y en cuánto."),
  entry("al siguiente nivel", HYPE, "Di qué cambió y en cuánto."),
  entry("de manera significativa", FILLER, "Pon la cifra."),
  entry("de forma integral", FILLER, PLAIN),
  entry("holístic[oa]", HYPE, PLAIN),
  entry("sin precedentes", HYPE, "Pon la cifra o la comparación."),
  entry("aportar valor", FILLER, "Di qué valor y para quién."),
  entry("valor añadido", FILLER, "Di qué valor y para quién."),
  entry("zona de confort", FILLER, "Cuenta la situación concreta que te incomodó."),
  entry("mentalidad de crecimiento", FILLER, "Cuenta qué hiciste distinto."),
  entry("estoy emocionad[oa] de anunciar", FRAME, "Anuncia directamente."),
  entry("me complace anunciar", FRAME, "Anuncia directamente."),
  entry("¿alguna vez te has preguntado", FRAME, "Empieza por la respuesta o por el dato."),
  entry("imagina un mundo", FRAME, "Empieza por la situación real."),
  entry("déjame contarte", FRAME, CUT),
  entry("a continuación te (?:comparto|cuento)", FRAME, CUT),
];

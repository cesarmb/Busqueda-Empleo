// Frases de relleno típicas de texto generado en inglés. Lista propia de este proyecto (constitución 1.1.0),
// armada con patrones públicamente conocidos; no copia ninguna lista de terceros. Motivos y sugerencias en español,
// como el resto de la interfaz.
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

export const LEXICON_EN: readonly LexiconEntry[] = [
  entry("in today's (?:fast-paced|ever-changing|digital|modern) (?:world|landscape|age)", FILLER, CUT),
  entry("in the ever-evolving (?:world|landscape)", FILLER, CUT),
  entry("ever-evolving landscape", FILLER, CUT),
  entry("in an increasingly", FILLER, CUT),
  entry("delv(?:e|es|ed|ing)", FILLER, PLAIN),
  entry("game[- ]changer", HYPE, "Di qué cambió y en cuánto."),
  entry("unlock (?:your|the|their) (?:full )?potential", HYPE, PLAIN),
  entry("unlock(?:s|ed|ing)?", HYPE, PLAIN),
  entry("leverag(?:e|es|ed|ing)", HYPE, PLAIN),
  entry("synerg(?:y|ies)", HYPE, PLAIN),
  entry("paradigm shift", HYPE, PLAIN),
  entry("it(?:'s| is) important to (?:note|remember|recognize)", FRAME, CUT),
  entry("it(?:'s| is) worth noting", FRAME, CUT),
  entry("worth noting that", FRAME, CUT),
  entry("at the end of the day", FILLER, CUT),
  entry("needless to say", FILLER, CUT),
  entry("in conclusion", FILLER, "Cierra con tu opinión o una pregunta, sin anunciarlo."),
  entry("to sum up", FILLER, "Cierra con tu opinión o una pregunta, sin anunciarlo."),
  entry("navigat(?:e|ing) the (?:complexities|challenges|landscape)", HYPE, PLAIN),
  entry("seamless(?:ly)?", HYPE, PLAIN),
  entry("robust", HYPE, PLAIN),
  entry("holistic", HYPE, PLAIN),
  entry("cutting-edge", HYPE, PLAIN),
  entry("groundbreaking", HYPE, "Pon la cifra o la comparación."),
  entry("revolutioniz(?:e|es|ed|ing)", HYPE, PLAIN),
  entry("transformative", HYPE, PLAIN),
  entry("empower(?:s|ed|ing|ment)?", HYPE, PLAIN),
  entry("elevat(?:e|es|ed|ing) (?:your|the|our)", HYPE, PLAIN),
  entry("tapestry", HYPE, PLAIN),
  entry("testament to", HYPE, PLAIN),
  entry(
    "(?:this|my|a|the) journey",
    HYPE,
    "Llámalo por su nombre: el proyecto, el año, el cambio de trabajo.",
  ),
  entry("embark(?:ed|ing)? on", HYPE, PLAIN),
  entry("deep dive", FILLER, PLAIN),
  entry("let's dive in", FRAME, CUT),
  entry("dive (?:deep|into)", FILLER, PLAIN),
  entry("unleash(?:es|ed|ing)?", HYPE, PLAIN),
  entry("harness(?:ing)? the power", HYPE, PLAIN),
  entry("stay ahead of the curve", FILLER, PLAIN),
  entry("thought leader(?:ship)?", HYPE, PLAIN),
  entry("i'm (?:thrilled|excited|delighted) to (?:announce|share)", FRAME, "Anuncia directamente."),
  entry("(?:i am|i'm) humbled", FRAME, "Anuncia directamente."),
  entry("furthermore", FILLER, CUT),
  entry("moreover", FILLER, CUT),
  entry("in the realm of", FILLER, CUT),
  entry("plays? a (?:crucial|pivotal|vital|key) role", HYPE, PLAIN),
  entry("pivotal", HYPE, PLAIN),
  entry("crucial", HYPE, "Explica la consecuencia concreta en lugar de calificarla."),
  entry("have you ever wondered", FRAME, "Empieza por la respuesta o por el dato."),
  entry("imagine a world", FRAME, "Empieza por la situación real."),
];

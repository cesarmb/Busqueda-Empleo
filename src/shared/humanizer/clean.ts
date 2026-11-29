// "Limpiar lo mecánico" (002, FR-024): quita caracteres invisibles y cambia rayas y comillas tipográficas por
// puntuación normal. Nunca cambia una palabra.

const INVISIBLE = /\u200B|\u200C|\u200D|\u2060|\uFEFF|\u00AD/gu;

export function cleanMechanical(text: string): string {
  return (
    text
      .replace(INVISIBLE, "")
      // Raya larga, con o sin espacios: una coma.
      .replace(/\s*[—―]\s*/gu, ", ")
      // Raya media entre palabras (no en un rango como 2020–2024): una coma.
      .replace(/(?<!\p{N})\s+–\s+(?!\p{N})/gu, ", ")
      .replace(/[“”]/gu, '"')
      .replace(/[‘’]/gu, "'")
      // Una coma que quedó junto a otro signo.
      .replace(/,\s*([.,;:!?])/gu, "$1")
  );
}

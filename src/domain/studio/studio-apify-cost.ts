// Lo que costaría una lectura de LinkedIn con Apify (003, FR-012, FR-018, FR-021; research R8). Se muestra antes de
// confirmar como un máximo: el arranque de cada corrida más cada resultado posible, redondeado hacia arriba a centavos.

export type ReaderCall = "post" | "recentPosts" | "comments" | "engagers";

/** Resultados que se piden como máximo en cada lectura. */
export const READER_LIMITS: Readonly<Record<ReaderCall, number>> = {
  post: 1,
  recentPosts: 10,
  comments: 100,
  engagers: 50,
};

/** Corridas por lectura: quién interactuó hace una por tipo (reacciones y comentarios). */
const RUNS: Readonly<Record<ReaderCall, number>> = { post: 1, recentPosts: 1, comments: 1, engagers: 2 };

// Tienda de Apify, 2026-11-29: los actores sin cookies cobran de US$1 a US$5 por 1,000 resultados; se toma el máximo.
// En millonésimas de dólar para no acumular errores de redondeo.
const MICRO_PER_RESULT = 5_000;
const MICRO_PER_RUN = 1_000;

export function estimateReaderCost(call: ReaderCall, maxItems: number): { readonly usd: number } {
  const items = Math.min(Math.max(1, Math.trunc(maxItems)), READER_LIMITS[call]);
  const runs = RUNS[call];
  const micro = runs * MICRO_PER_RUN + runs * items * MICRO_PER_RESULT;
  return { usd: Math.ceil(micro / 10_000) / 100 };
}

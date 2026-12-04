// Estimado de lo que una búsqueda pediría a Apify con la cuenta del usuario (caso límite del spec, T105).
import type { Modality } from "./filters.js";
import type { PortalId } from "./vacancy.js";

/** Vacantes que se piden a Apify por corrida. */
export const APIFY_ITEMS_PER_RUN = 50;
/** Más de esto en total pide confirmación antes de buscar. */
export const APIFY_CONFIRM_THRESHOLD = 300;

/** Precio aproximado por vacante de cada actor (tienda de Apify, plan gratis, 2026-11-27). */
const USD_PER_ITEM: Partial<Record<PortalId, number>> = {
  linkedin: 0.002,
  indeed: 0.0001,
  // US$0.00099 por vacante más US$0.0005 al arrancar cada corrida, redondeado.
  occ: 0.001,
  // 005: crw/google-jobs-scraper cobra US$0.005 por vacante (y US$0.00005 por arranque, despreciable).
  google_jobs: 0.005,
};

export interface ApifyCost {
  readonly items: number;
  readonly usd: number;
  readonly needsConfirmation: boolean;
}

/** Una corrida por tema y por grupo de modalidad (presencial/híbrido y remoto) en cada portal de Apify. */
export function estimateApifyCost(
  portals: readonly PortalId[],
  filters: { readonly topics: readonly string[]; readonly modalities: readonly Modality[] },
): ApifyCost {
  const groups =
    (filters.modalities.includes("onsite") || filters.modalities.includes("hybrid") ? 1 : 0) +
    (filters.modalities.includes("remote") ? 1 : 0);
  let items = 0;
  let usd = 0;
  for (const portal of portals) {
    const price = USD_PER_ITEM[portal];
    if (price === undefined) continue;
    const portalItems = filters.topics.length * groups * APIFY_ITEMS_PER_RUN;
    items += portalItems;
    usd += portalItems * price;
  }
  return { items, usd, needsConfirmation: items > APIFY_CONFIRM_THRESHOLD };
}

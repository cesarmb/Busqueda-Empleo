// Partes comunes de los portales que se leen con actores de Apify y el token del usuario (LinkedIn, Indeed).
import { createApifyClient } from "../apify.js";
import { failed } from "./common.js";
import type { PortalContext, PortalOutcome, PortalQuery } from "./types.js";

/** Vacantes que se piden por corrida; también sirve para estimar el costo antes de buscar (T105). */
export const APIFY_ITEMS_PER_RUN = 50;

export interface ApifyRunPlan {
  /** true en la corrida de vacantes remotas. */
  readonly remote: boolean;
}

/** Una corrida para presencial/híbrido en la ubicación y otra para remoto, según las modalidades pedidas. */
export function runPlans(query: Pick<PortalQuery, "modalities">): ApifyRunPlan[] {
  const plans: ApifyRunPlan[] = [];
  if (query.modalities.includes("onsite") || query.modalities.includes("hybrid"))
    plans.push({ remote: false });
  if (query.modalities.includes("remote")) plans.push({ remote: true });
  return plans;
}

export function isCdmx(location: string): boolean {
  const n = location.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  return n === "cdmx" || n.includes("ciudad de mexico") || n.includes("mexico city");
}

/** Ejecuta el actor y traduce sus errores al contrato de los portales. */
export async function runApifyActor(
  ctx: PortalContext,
  actor: string,
  input: Record<string, unknown>,
): Promise<{ ok: true; items: Record<string, unknown>[] } | { ok: false; outcome: PortalOutcome }> {
  const token = ctx.connection?.apifyToken;
  if (token === undefined || token === "") return { ok: false, outcome: failed({ kind: "connection" }, []) };
  const run = await createApifyClient(ctx.http).runActor(token, actor, input, {
    signal: ctx.signal,
    maxItems: APIFY_ITEMS_PER_RUN,
  });
  if (run.ok) return run;
  switch (run.error) {
    case "expired":
      return { ok: false, outcome: failed({ kind: "expired" }, []) };
    case "cancelled":
      return { ok: false, outcome: failed({ kind: "unknown", message: "Búsqueda cancelada" }, []) };
    case "failed":
      return {
        ok: false,
        outcome: failed({ kind: "unknown", message: run.message ?? "El actor de Apify falló" }, []),
      };
    default:
      return { ok: false, outcome: failed({ kind: "unknown", message: "Apify no respondió" }, []) };
  }
}

export function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

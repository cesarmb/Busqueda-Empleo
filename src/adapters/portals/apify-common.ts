// Partes comunes de los portales que se leen con actores de Apify y el token del usuario (LinkedIn, Indeed).

import { APIFY_ITEMS_PER_RUN } from "../../domain/apify-cost.js";
import { createApifyClient } from "../apify.js";
import { failed, topicMatches } from "./common.js";
import type { PortalContext, PortalOutcome, PortalQuery, RawVacancy } from "./types.js";

export { APIFY_ITEMS_PER_RUN };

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
  timeoutSecs?: number,
): Promise<{ ok: true; items: Record<string, unknown>[] } | { ok: false; outcome: PortalOutcome }> {
  const token = ctx.connection?.apifyToken;
  if (token === undefined || token === "") return { ok: false, outcome: failed({ kind: "connection" }, []) };
  const run = await createApifyClient(ctx.http, ctx.clock).runActor(token, actor, input, {
    signal: ctx.signal,
    maxItems: APIFY_ITEMS_PER_RUN,
    ...(timeoutSecs === undefined ? {} : { timeoutSecs }),
  });
  if (run.ok) return run;
  switch (run.error) {
    case "expired":
      return { ok: false, outcome: failed({ kind: "expired" }, []) };
    case "quota":
      return { ok: false, outcome: failed({ kind: "quota" }, []) };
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

/**
 * Corre el actor una vez por plan (presencial/híbrido y remoto) y junta las vacantes del tema, sin repetidos.
 * Las corridas van a la vez: cada una tarda lo que tarde el actor (LinkedIn ~80 s en el recorrido de
 * quickstart) y en serie pasarían del límite de 150 s por portal. Se juntan en el orden de los planes.
 */
export async function searchWithApify(
  query: PortalQuery,
  ctx: PortalContext,
  actor: string,
  inputFor: (plan: ApifyRunPlan) => Record<string, unknown>,
  toVacancy: (item: Record<string, unknown>, plan: ApifyRunPlan) => RawVacancy | null,
  /** 005: tope de cada corrida en segundos (ver `runActor`). */
  runTimeoutSecs?: number,
): Promise<PortalOutcome> {
  const byLink = new Map<string, RawVacancy>();
  const add = (found: readonly (RawVacancy | null)[]) => {
    for (const v of found) {
      if (
        v !== null &&
        !byLink.has(v.link) &&
        topicMatches(
          query.topic,
          `${v.title}
${v.description ?? ""}`,
        )
      ) {
        byLink.set(v.link, v);
      }
    }
  };
  const runs = await Promise.all(
    runPlans(query).map(async (plan) => {
      const run = await runApifyActor(ctx, actor, inputFor(plan), runTimeoutSecs);
      if (!run.ok) return { outcome: run.outcome, found: [] };
      const found = run.items.map((item) => toVacancy(item, plan));
      if (run.items.length > 0 && found.every((v) => v === null)) {
        return { outcome: failed({ kind: "changed" }, []), found: [] };
      }
      add(found);
      ctx.onProgress(byLink.size);
      return { outcome: null, found };
    }),
  );
  // Se reconstruye en el orden de los planes para que el resultado no dependa de cuál terminó antes.
  byLink.clear();
  for (const run of runs) add(run.found);
  for (const { outcome } of runs) {
    if (outcome !== null && !outcome.ok) return failed(outcome.error, [...byLink.values()]);
  }
  return { ok: true, vacancies: [...byLink.values()] };
}

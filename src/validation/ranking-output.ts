// Validación de la salida del ranking, igual para los tres proveedores (contracts/external-services.md).
import type { RankableVacancy, Ranking } from "../domain/ranking.js";

export type RankingValidation =
  | { readonly ok: true; readonly rankings: Ranking[] }
  | {
      readonly ok: false;
      readonly reason: string;
      /** Si solo faltan vacantes: las que sí llegaron bien, para pedir únicamente las faltantes. */
      readonly partial?: Ranking[];
    };

/** Cierre del "Por qué" según contracts/export-formats.md. */
const SOURCE_NOTE = {
  description: "Puntaje con descripción leída",
  card: "Puntaje solo con tarjeta",
} as const;

function fail(reason: string): RankingValidation {
  return { ok: false, reason };
}

/**
 * Exige una entrada por vacante del lote, con id conocido, puntaje entero en 0-100 y un "Por qué".
 * La fuente la decide el sitio (si leyó o no la descripción), no el modelo (FR-017b).
 */
export function validateRankingOutput(text: string, batch: readonly RankableVacancy[]): RankingValidation {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail("La respuesta no es JSON");
  }
  const items = (data as { rankings?: unknown } | null)?.rankings;
  if (!Array.isArray(items)) return fail("Falta la lista de rankings");

  const known = new Map(batch.map((v) => [v.id, v]));
  const seen = new Set<string>();
  const rankings: Ranking[] = [];
  for (const item of items) {
    const r = (item ?? {}) as Record<string, unknown>;
    const { vacancyId, score, why } = r;
    if (typeof vacancyId !== "string" || typeof why !== "string" || why.trim() === "") {
      return fail("Entrada sin vacancyId o sin why");
    }
    const vacancy = known.get(vacancyId);
    if (vacancy === undefined) return fail(`Vacante desconocida: ${vacancyId}`);
    if (seen.has(vacancyId)) return fail(`Vacante repetida: ${vacancyId}`);
    if (typeof score !== "number" || !Number.isInteger(score) || score < 0 || score > 100) {
      return fail(`Puntaje inválido para ${vacancyId}`);
    }
    seen.add(vacancyId);
    const source = vacancy.description === null ? "card" : "description";
    const reason = why.trim().replace(/[.\s]+$/, "");
    rankings.push({ vacancyId, score, source, why: `${reason}. ${SOURCE_NOTE[source]}` });
  }
  if (seen.size !== batch.length) {
    return {
      ok: false,
      reason: `Faltan vacantes en el ranking (${batch.length - seen.size} de ${batch.length})`,
      ...(rankings.length === 0 ? {} : { partial: rankings }),
    };
  }
  return { ok: true, rankings };
}

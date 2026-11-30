// Encargo común del ranking contra CV (FR-017, FR-017a, FR-017b): lo usan igual Claude, ChatGPT, Gemini y OpenRouter.
import { sortByScore } from "./ordering.js";

/** Lo que se le manda al proveedor de cada vacante. */
export interface RankableVacancy {
  readonly id: string;
  readonly title: string;
  readonly company: string;
  readonly modality: string;
  readonly location: string;
  readonly salary: string | null;
  readonly publishedOn: string;
  readonly english: string;
  readonly applicants: number | null;
  /** null = solo se leyó la tarjeta. */
  readonly description: string | null;
}

export interface Ranking {
  readonly vacancyId: string;
  readonly score: number;
  readonly why: string;
  readonly source: "description" | "card";
}

export const BATCH_SIZE = 50;
const MAX_DESCRIPTION_CHARS = 4_000;

export const RANKING_CRITERIA = `Califica de 0 a 100 la probabilidad de que el dueño del CV adjunto consiga una entrevista en cada vacante.
Suben el puntaje: la tecnología central del CV en el título de la vacante, el nivel senior o líder, un sueldo
sobre el piso salarial, un sector que coincide con la experiencia del CV, la publicación reciente y pocos
postulantes.
Bajan el puntaje: el nivel junior o medio, el frontend obligatorio, un stack distinto al del CV, un inglés
exigido mayor al que muestra el CV, un sueldo bajo el piso salarial y la publicación vieja.
En "why" da las razones concretas en una o dos frases en español. Usa "source": "description" solo si la
vacante trae descripción; si solo trae la tarjeta usa "card".
Devuelve exactamente una entrada por vacante, con su mismo "id" en "vacancyId".`;

/** Esquema de salida común (contracts/external-services.md). */
export const RANKING_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["rankings"],
  properties: {
    rankings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["vacancyId", "score", "why", "source"],
        properties: {
          vacancyId: { type: "string" },
          score: { type: "integer", minimum: 0, maximum: 100 },
          why: { type: "string" },
          source: { type: "string", enum: ["description", "card"] },
        },
      },
    },
  },
} as const;

export function toBatches<T>(items: readonly T[], size = BATCH_SIZE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Texto del encargo: criterios, piso salarial y las vacantes del lote (el CV va aparte como PDF). */
export function buildRankingInstructions(
  vacancies: readonly RankableVacancy[],
  salaryFloor: number | null,
): string {
  const floor =
    salaryFloor === null
      ? "El usuario no fijó piso salarial."
      : `Piso salarial del usuario: ${salaryFloor.toLocaleString("en-US")} MXN mensuales.`;
  const lines = vacancies.map((v) =>
    JSON.stringify({
      id: v.id,
      title: v.title,
      company: v.company,
      modality: v.modality,
      location: v.location,
      salary: v.salary,
      publishedOn: v.publishedOn,
      english: v.english,
      applicants: v.applicants,
      source: v.description === null ? "card" : "description",
      description: v.description?.slice(0, MAX_DESCRIPTION_CHARS) ?? null,
    }),
  );
  return `${RANKING_CRITERIA}\n\n${floor}\n\nVacantes (una por línea, en JSON):\n${lines.join("\n")}`;
}

/** Ranking 1..N por puntaje descendente (los empates conservan el orden recibido). */
/**
 * Ranking 1..n en el mismo orden que la tabla (`sortByScore`): puntaje descendente y, en empate, la vacante más
 * reciente primero. `dates` trae la fecha de publicación de cada vacante.
 */
export function assignRanks(
  rankings: readonly { readonly vacancyId: string; readonly score: number }[],
  dates: ReadonlyMap<string, { readonly publishedOn: string; readonly publishedApprox: boolean }>,
  today: string,
): Map<string, number> {
  const items = rankings.map((r) => ({
    ...r,
    publishedOn: dates.get(r.vacancyId)?.publishedOn ?? "",
    publishedApprox: dates.get(r.vacancyId)?.publishedApprox ?? true,
  }));
  return new Map(sortByScore(items, today).map((r, i) => [r.vacancyId, i + 1]));
}

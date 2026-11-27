import { ageInDays } from "./dates.js";

interface Sortable {
  readonly publishedOn: string;
  readonly publishedApprox: boolean;
  readonly score?: number | null;
}

function byRecency(today: string) {
  return (a: Sortable, b: Sortable): number => {
    const diff =
      ageInDays({ publishedOn: a.publishedOn, approx: a.publishedApprox }, today) -
      ageInDays({ publishedOn: b.publishedOn, approx: b.publishedApprox }, today);
    if (diff !== 0) return diff;
    return Number(a.publishedApprox) - Number(b.publishedApprox);
  };
}

/** Sin ranking: más reciente primero; aproximadas después de exactas de la misma edad. */
export function sortByRecency<T extends Sortable>(items: readonly T[], today: string): T[] {
  return [...items].sort(byRecency(today));
}

/** Con ranking: puntaje descendente; empates por fecha. */
export function sortByScore<T extends Sortable>(items: readonly T[], today: string): T[] {
  const recency = byRecency(today);
  return [...items].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || recency(a, b));
}

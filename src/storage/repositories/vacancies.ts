import { dedupeKey, mergeDuplicates } from "../../domain/dedupe.js";
import type { IdGenerator } from "../../domain/ports.js";
import type { PortalId, Vacancy, VacancyModality } from "../../domain/vacancy.js";
import { type Database, transaction } from "../db.js";

export interface StoredVacancy extends Vacancy {
  readonly id: string;
  readonly rank: number | null;
  readonly score: number | null;
  readonly why: string | null;
  readonly scoreSource: "description" | "card" | null;
}

export interface VacanciesRepo {
  /** Guarda las vacantes fusionándolas con las ya guardadas de la misma búsqueda (FR-015). */
  merge(searchJobId: string, incoming: readonly Vacancy[]): void;
  list(searchJobId: string, page: { readonly offset: number; readonly limit: number }): StoredVacancy[];
  all(searchJobId: string): StoredVacancy[];
  count(searchJobId: string): number;
  /** Vacantes que ya tienen puntaje: el avance del ranking mientras se calcula. */
  countScored(searchJobId: string): number;
  /** Guarda el puntaje de un lote apenas llega, sin lugar todavía: el avance no se pierde si falla otro lote. */
  saveScores(
    searchJobId: string,
    rows: readonly {
      readonly vacancyId: string;
      readonly score: number;
      readonly why: string;
      readonly source: "description" | "card";
    }[],
  ): void;
  /** Borra puntajes y lugares para recalcular el ranking desde cero. */
  clearRanking(searchJobId: string): void;
  /** Guarda ranking, puntaje, razones y fuente (FR-017, FR-017b). */
  saveRanking(
    searchJobId: string,
    rows: readonly {
      readonly vacancyId: string;
      readonly rank: number;
      readonly score: number;
      readonly why: string;
      readonly source: "description" | "card";
    }[],
  ): void;
}

type Row = Record<string, unknown>;

const COLUMNS =
  "id, title, company, link, modality, location, salary, published_on, published_approx, topic, english, portals, applicants, description, rank, score, why, score_source, via, fallback_link";

function toVacancy(r: Row): StoredVacancy {
  return {
    id: String(r.id),
    title: String(r.title),
    company: String(r.company),
    link: String(r.link),
    modality: String(r.modality) as VacancyModality,
    location: String(r.location),
    salary: r.salary === "" ? null : String(r.salary),
    publishedOn: String(r.published_on),
    publishedApprox: Number(r.published_approx) === 1,
    topic: String(r.topic),
    english: String(r.english),
    portals: JSON.parse(String(r.portals)) as PortalId[],
    applicants: r.applicants === null ? null : Number(r.applicants),
    description: r.description === null ? null : String(r.description),
    via: r.via === null || r.via === undefined ? null : String(r.via),
    fallbackLink: r.fallback_link === null || r.fallback_link === undefined ? null : String(r.fallback_link),
    rank: r.rank === null ? null : Number(r.rank),
    score: r.score === null ? null : Number(r.score),
    why: r.why === null ? null : String(r.why),
    scoreSource: r.score_source === null ? null : (String(r.score_source) as "description" | "card"),
  };
}

function values(v: Vacancy): (string | number | null)[] {
  return [
    v.title,
    v.company,
    v.link,
    v.modality,
    v.location,
    v.salary ?? "",
    v.publishedOn,
    v.publishedApprox ? 1 : 0,
    v.topic,
    v.english,
    JSON.stringify(v.portals),
    v.applicants,
    v.description,
    v.via ?? null,
    v.fallbackLink ?? null,
  ];
}

export function createVacanciesRepo(db: Database, ids: IdGenerator): VacanciesRepo {
  const byKey = db.prepare(`SELECT ${COLUMNS} FROM vacancies WHERE search_job_id = ? AND dedupe_key = ?`);
  const insert = db.prepare(
    `INSERT INTO vacancies (title, company, link, modality, location, salary, published_on, published_approx,
       topic, english, portals, applicants, description, via, fallback_link, id, search_job_id, dedupe_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const update = db.prepare(
    `UPDATE vacancies SET title = ?, company = ?, link = ?, modality = ?, location = ?, salary = ?, published_on = ?,
       published_approx = ?, topic = ?, english = ?, portals = ?, applicants = ?, description = ?, via = ?,
       fallback_link = ? WHERE id = ?`,
  );
  const page = db.prepare(
    `SELECT ${COLUMNS} FROM vacancies WHERE search_job_id = ? ORDER BY rowid LIMIT ? OFFSET ?`,
  );
  const allRows = db.prepare(`SELECT ${COLUMNS} FROM vacancies WHERE search_job_id = ? ORDER BY rowid`);
  const countRows = db.prepare("SELECT COUNT(*) AS n FROM vacancies WHERE search_job_id = ?");
  const countScoredRows = db.prepare(
    "SELECT COUNT(*) AS n FROM vacancies WHERE search_job_id = ? AND score IS NOT NULL",
  );
  const clearRanking = db.prepare(
    "UPDATE vacancies SET rank = NULL, score = NULL, why = NULL, score_source = NULL WHERE search_job_id = ?",
  );
  const setRanking = db.prepare(
    "UPDATE vacancies SET rank = ?, score = ?, why = ?, score_source = ? WHERE id = ? AND search_job_id = ?",
  );

  return {
    merge(searchJobId, incoming) {
      transaction(db, () => {
        for (const v of mergeDuplicates(incoming)) {
          const key = dedupeKey(v.company, v.title);
          const row = byKey.get(searchJobId, key);
          if (row === undefined) {
            insert.run(...values(v), ids.next(), searchJobId, key);
            continue;
          }
          const existing = toVacancy(row);
          const [merged] = mergeDuplicates([existing, v]);
          if (merged !== undefined) update.run(...values(merged), existing.id);
        }
      });
    },
    list(searchJobId, { offset, limit }) {
      return page.all(searchJobId, limit, offset).map(toVacancy);
    },
    all(searchJobId) {
      return allRows.all(searchJobId).map(toVacancy);
    },
    count(searchJobId) {
      return Number(countRows.get(searchJobId)?.n ?? 0);
    },
    countScored(searchJobId) {
      return Number(countScoredRows.get(searchJobId)?.n ?? 0);
    },
    saveScores(searchJobId, rows) {
      transaction(db, () => {
        for (const r of rows) setRanking.run(null, r.score, r.why, r.source, r.vacancyId, searchJobId);
      });
    },
    clearRanking(searchJobId) {
      clearRanking.run(searchJobId);
    },
    saveRanking(searchJobId, rows) {
      transaction(db, () => {
        clearRanking.run(searchJobId);
        for (const r of rows) setRanking.run(r.rank, r.score, r.why, r.source, r.vacancyId, searchJobId);
      });
    },
  };
}

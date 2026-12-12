// 006, data-model.md: la Fase 0 del estudio. Dos tablas nuevas, una fila por persona, con el texto cifrado; no se
// reconstruye nada existente.
export const MIGRATION_009 = `
CREATE TABLE studio_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data_enc TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE studio_profile_reviews (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  profile_hash TEXT NOT NULL,
  total INTEGER NOT NULL CHECK (total BETWEEN 0 AND 100),
  previous_total INTEGER CHECK (previous_total IS NULL OR previous_total BETWEEN 0 AND 100),
  provider TEXT NOT NULL,
  scored_at TEXT NOT NULL,
  criteria_enc TEXT NOT NULL,
  proposals_enc TEXT,
  proposed_at TEXT
);
`;

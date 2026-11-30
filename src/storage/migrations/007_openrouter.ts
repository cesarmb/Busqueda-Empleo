// 004, OpenRouter como cuarto proveedor (data-model.md). SQLite no deja cambiar un CHECK: se reconstruyen
// `connections` (suma `ai_openrouter` y la columna `model`), `cv_consents` y `search_jobs` (suman `openrouter`).
// `search_jobs` tiene hijas con ON DELETE CASCADE (`vacancies`, `exports`): esta migración corre con las claves
// foráneas apagadas (`foreignKeysOff` en db.ts) para que el DROP TABLE no las borre.
export const MIGRATION_007 = `
CREATE TABLE connections_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool TEXT NOT NULL CHECK (tool IN ('google_sheets', 'apify', 'ai_anthropic', 'ai_openai', 'ai_gemini', 'ai_openrouter', 'publora')),
  status TEXT NOT NULL CHECK (status IN ('connected', 'expired', 'revoked')),
  secret BLOB NOT NULL,
  secret_hint TEXT,
  preferred_for_ranking INTEGER NOT NULL DEFAULT 0 CHECK (preferred_for_ranking IN (0, 1)),
  connected_at TEXT NOT NULL,
  last_checked_at TEXT NOT NULL,
  model TEXT CHECK (model IS NULL OR length(model) <= 100),
  UNIQUE (user_id, tool),
  CHECK (tool <> 'ai_openrouter' OR model IS NOT NULL)
);
INSERT INTO connections_new (id, user_id, tool, status, secret, secret_hint, preferred_for_ranking, connected_at, last_checked_at)
  SELECT id, user_id, tool, status, secret, secret_hint, preferred_for_ranking, connected_at, last_checked_at FROM connections;
DROP TABLE connections;
ALTER TABLE connections_new RENAME TO connections;
CREATE UNIQUE INDEX connections_one_preferred ON connections(user_id) WHERE preferred_for_ranking = 1;

CREATE TABLE cv_consents_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('anthropic', 'openai', 'gemini', 'openrouter')),
  granted_at TEXT NOT NULL,
  revoked_at TEXT,
  text_version TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'ranking' CHECK (purpose IN ('ranking', 'studio'))
);
INSERT INTO cv_consents_new (id, user_id, provider, granted_at, revoked_at, text_version, purpose)
  SELECT id, user_id, provider, granted_at, revoked_at, text_version, purpose FROM cv_consents;
DROP TABLE cv_consents;
ALTER TABLE cv_consents_new RENAME TO cv_consents;
CREATE INDEX cv_consents_user ON cv_consents(user_id, provider, purpose);

CREATE TABLE search_jobs_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filters TEXT NOT NULL,
  portals TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'done', 'done_with_failures', 'cancelled', 'failed')),
  progress TEXT NOT NULL,
  with_ranking INTEGER NOT NULL CHECK (with_ranking IN (0, 1)),
  ranking_provider TEXT CHECK (ranking_provider IS NULL OR ranking_provider IN ('anthropic', 'openai', 'gemini', 'openrouter')),
  ranking_status TEXT NOT NULL CHECK (ranking_status IN ('none', 'pending', 'done', 'failed')),
  ranking_error TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT,
  ranking_started_at TEXT
);
INSERT INTO search_jobs_new (id, user_id, filters, portals, status, progress, with_ranking, ranking_provider, ranking_status, ranking_error, created_at, finished_at, ranking_started_at)
  SELECT id, user_id, filters, portals, status, progress, with_ranking, ranking_provider, ranking_status, ranking_error, created_at, finished_at, ranking_started_at FROM search_jobs;
DROP TABLE search_jobs;
ALTER TABLE search_jobs_new RENAME TO search_jobs;
CREATE INDEX search_jobs_user ON search_jobs(user_id, created_at);
CREATE INDEX search_jobs_status ON search_jobs(status);
`;

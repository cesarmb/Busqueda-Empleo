// Migración inicial (data-model.md). Se guarda como módulo TS para que `tsc` la incluya en la
// compilación sin pasos extra de copia de archivos .sql.
export const MIGRATION_001 = /* sql */ `
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
  status TEXT NOT NULL CHECK (status IN ('active', 'deactivated', 'erased')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deactivated_at TEXT,
  erased_at TEXT
);

CREATE TABLE user_sections (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  section TEXT NOT NULL CHECK (section IN ('home', 'search', 'portals', 'connect', 'admin_portals', 'admin_users')),
  PRIMARY KEY (user_id, section)
);

CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE oauth_states (
  state TEXT PRIMARY KEY,
  code_verifier BLOB NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('login', 'connect_sheets')),
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE portals (
  id TEXT PRIMARY KEY CHECK (id IN ('occ', 'hireline', 'indeed', 'michael_page', 'computrabajo', 'linkedin')),
  name TEXT NOT NULL,
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  requires_connection TEXT CHECK (requires_connection IS NULL OR requires_connection = 'apify')
);

CREATE TABLE user_portal_selection (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  portal_id TEXT NOT NULL REFERENCES portals(id),
  PRIMARY KEY (user_id, portal_id)
);

CREATE TABLE connections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool TEXT NOT NULL CHECK (tool IN ('google_sheets', 'apify', 'ai_anthropic', 'ai_openai', 'ai_gemini')),
  status TEXT NOT NULL CHECK (status IN ('connected', 'expired', 'revoked')),
  secret BLOB NOT NULL,
  secret_hint TEXT,
  preferred_for_ranking INTEGER NOT NULL DEFAULT 0 CHECK (preferred_for_ranking IN (0, 1)),
  connected_at TEXT NOT NULL,
  last_checked_at TEXT NOT NULL,
  UNIQUE (user_id, tool)
);
CREATE UNIQUE INDEX connections_one_preferred ON connections(user_id) WHERE preferred_for_ranking = 1;

CREATE TABLE cvs (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  content BLOB NOT NULL,
  uploaded_at TEXT NOT NULL
);

CREATE TABLE cv_consents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('anthropic', 'openai', 'gemini')),
  granted_at TEXT NOT NULL,
  revoked_at TEXT,
  text_version TEXT NOT NULL
);
CREATE INDEX cv_consents_user ON cv_consents(user_id, provider);

CREATE TABLE search_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filters TEXT NOT NULL,
  portals TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'done', 'done_with_failures', 'cancelled', 'failed')),
  progress TEXT NOT NULL,
  with_ranking INTEGER NOT NULL CHECK (with_ranking IN (0, 1)),
  ranking_provider TEXT CHECK (ranking_provider IS NULL OR ranking_provider IN ('anthropic', 'openai', 'gemini')),
  ranking_status TEXT NOT NULL CHECK (ranking_status IN ('none', 'pending', 'done', 'failed')),
  ranking_error TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX search_jobs_user ON search_jobs(user_id, created_at);
CREATE INDEX search_jobs_status ON search_jobs(status);

CREATE TABLE vacancies (
  id TEXT PRIMARY KEY,
  search_job_id TEXT NOT NULL REFERENCES search_jobs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  link TEXT NOT NULL,
  modality TEXT NOT NULL CHECK (modality IN ('Presencial', 'Híbrido', 'Remoto', 'No especifica', 'No verificado')),
  location TEXT NOT NULL,
  salary TEXT NOT NULL,
  published_on TEXT NOT NULL,
  published_approx INTEGER NOT NULL CHECK (published_approx IN (0, 1)),
  topic TEXT NOT NULL,
  english TEXT NOT NULL,
  portals TEXT NOT NULL,
  applicants INTEGER,
  dedupe_key TEXT NOT NULL,
  rank INTEGER,
  score INTEGER CHECK (score IS NULL OR score BETWEEN 0 AND 100),
  why TEXT,
  score_source TEXT CHECK (score_source IS NULL OR score_source IN ('description', 'card')),
  UNIQUE (search_job_id, dedupe_key)
);

CREATE TABLE exports (
  id TEXT PRIMARY KEY,
  search_job_id TEXT NOT NULL REFERENCES search_jobs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('xlsx', 'google_sheets')),
  sheet_url TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE portal_health_events (
  id TEXT PRIMARY KEY,
  portal_id TEXT NOT NULL REFERENCES portals(id),
  occurred_at TEXT NOT NULL,
  ok INTEGER NOT NULL CHECK (ok IN (0, 1)),
  error_message TEXT
);
CREATE INDEX portal_health_recent ON portal_health_events(portal_id, occurred_at);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  occurred_at TEXT NOT NULL,
  actor_user_id TEXT,
  action TEXT NOT NULL CHECK (action IN (
    'user_created', 'user_deactivated', 'user_reactivated', 'user_erased', 'sections_changed',
    'role_changed', 'portal_activated', 'portal_deactivated', 'cv_consent_granted', 'cv_consent_revoked'
  )),
  target TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX audit_log_time ON audit_log(occurred_at);

INSERT INTO portals (id, name, active, requires_connection) VALUES
  ('occ', 'OCC', 1, NULL),
  ('hireline', 'Hireline', 1, NULL),
  ('indeed', 'Indeed', 1, 'apify'),
  ('michael_page', 'Michael Page', 1, NULL),
  ('computrabajo', 'Computrabajo', 1, NULL),
  ('linkedin', 'LinkedIn', 1, 'apify');
`;

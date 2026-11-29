// 002, estudio de LinkedIn (data-model.md). SQLite no deja cambiar un CHECK: user_sections se reconstruye para
// aceptar 'linkedin', que reciben solo los administradores activos (FR-001a). El consentimiento gana un propósito
// (ranking o studio, FR-015a). El contenido personal del estudio va cifrado en las columnas `content` (FR-027).
export const MIGRATION_005 = `
CREATE TABLE user_sections_new (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  section TEXT NOT NULL CHECK (section IN ('home', 'search', 'portals', 'connect', 'linkedin', 'admin_portals', 'admin_users')),
  PRIMARY KEY (user_id, section)
);
INSERT INTO user_sections_new (user_id, section) SELECT user_id, section FROM user_sections;
DROP TABLE user_sections;
ALTER TABLE user_sections_new RENAME TO user_sections;
INSERT OR IGNORE INTO user_sections (user_id, section)
  SELECT id, 'linkedin' FROM users WHERE role = 'admin' AND status = 'active';

ALTER TABLE cv_consents ADD COLUMN purpose TEXT NOT NULL DEFAULT 'ranking' CHECK (purpose IN ('ranking', 'studio'));
DROP INDEX IF EXISTS cv_consents_user;
CREATE INDEX cv_consents_user ON cv_consents(user_id, provider, purpose);

CREATE TABLE studio_voices (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  content BLOB NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE studio_stories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content BLOB NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX studio_stories_user ON studio_stories(user_id, created_at);

CREATE TABLE studio_weeks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start TEXT NOT NULL,
  content BLOB NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, week_start)
);

CREATE TABLE studio_drafts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start TEXT NOT NULL,
  day_index INTEGER CHECK (day_index BETWEEN 0 AND 6),
  status TEXT NOT NULL CHECK (status IN ('plan', 'draft', 'quality', 'approved', 'published', 'measured')),
  language TEXT NOT NULL CHECK (language IN ('es', 'en')),
  formula_id TEXT,
  content BLOB NOT NULL,
  score_total INTEGER CHECK (score_total BETWEEN 0 AND 100),
  scores TEXT,
  approved_at TEXT,
  exception_reason BLOB,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX studio_drafts_week ON studio_drafts(user_id, week_start);
`;

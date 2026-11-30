// 003, segunda entrega del estudio (data-model.md). SQLite no deja cambiar un CHECK: se reconstruyen `audit_log` para
// las acciones de publicar (FR-009), `connections` para aceptar Publora y `user_sections` para el permiso "Publicar en
// LinkedIn", que reciben solo los administradores activos (FR-001a). Las tablas nuevas guardan cifrado lo que es
// contenido o dato de terceros (columnas `content`).
export const MIGRATION_006 = `
CREATE TABLE audit_log_new (
  id TEXT PRIMARY KEY,
  occurred_at TEXT NOT NULL,
  actor_user_id TEXT,
  action TEXT NOT NULL CHECK (action IN (
    'user_created', 'user_deactivated', 'user_reactivated', 'user_erased', 'sections_changed',
    'role_changed', 'portal_activated', 'portal_deactivated', 'cv_consent_granted', 'cv_consent_revoked',
    'studio_post_scheduled', 'studio_post_rescheduled', 'studio_post_unscheduled', 'studio_comment_published'
  )),
  target TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}'
);
INSERT INTO audit_log_new SELECT id, occurred_at, actor_user_id, action, target, details FROM audit_log;
DROP TABLE audit_log;
ALTER TABLE audit_log_new RENAME TO audit_log;
CREATE INDEX audit_log_time ON audit_log(occurred_at);

CREATE TABLE connections_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool TEXT NOT NULL CHECK (tool IN ('google_sheets', 'apify', 'ai_anthropic', 'ai_openai', 'ai_gemini', 'publora')),
  status TEXT NOT NULL CHECK (status IN ('connected', 'expired', 'revoked')),
  secret BLOB NOT NULL,
  secret_hint TEXT,
  preferred_for_ranking INTEGER NOT NULL DEFAULT 0 CHECK (preferred_for_ranking IN (0, 1)),
  connected_at TEXT NOT NULL,
  last_checked_at TEXT NOT NULL,
  UNIQUE (user_id, tool)
);
INSERT INTO connections_new SELECT id, user_id, tool, status, secret, secret_hint, preferred_for_ranking, connected_at, last_checked_at FROM connections;
DROP TABLE connections;
ALTER TABLE connections_new RENAME TO connections;
CREATE UNIQUE INDEX connections_one_preferred ON connections(user_id) WHERE preferred_for_ranking = 1;

CREATE TABLE user_sections_new (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  section TEXT NOT NULL CHECK (section IN ('home', 'search', 'portals', 'connect', 'linkedin', 'linkedin_publish', 'admin_portals', 'admin_users')),
  PRIMARY KEY (user_id, section)
);
INSERT INTO user_sections_new (user_id, section) SELECT user_id, section FROM user_sections;
DROP TABLE user_sections;
ALTER TABLE user_sections_new RENAME TO user_sections;
INSERT OR IGNORE INTO user_sections (user_id, section)
  SELECT id, 'linkedin_publish' FROM users WHERE role = 'admin' AND status = 'active';

CREATE TABLE studio_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  publora_platform_id TEXT,
  publora_account_name BLOB,
  weekly_goal INTEGER NOT NULL DEFAULT 15 CHECK (weekly_goal BETWEEN 1 AND 100),
  updated_at TEXT NOT NULL
);

CREATE TABLE studio_schedules (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  draft_id TEXT NOT NULL REFERENCES studio_drafts(id) ON DELETE CASCADE,
  post_group_id TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('scheduled', 'unconfirmed', 'published', 'failed', 'cancelled')),
  idempotency_key TEXT NOT NULL,
  posted_urn TEXT,
  permalink TEXT,
  published_at TEXT,
  last_checked_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX studio_schedules_draft ON studio_schedules(user_id, draft_id);
CREATE INDEX studio_schedules_due ON studio_schedules(status, scheduled_at);

CREATE TABLE studio_interactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('comment', 'reply')),
  target_urn TEXT NOT NULL,
  parent_comment_urn TEXT,
  account_index INTEGER CHECK (account_index BETWEEN 0 AND 9),
  content BLOB NOT NULL,
  score_total INTEGER CHECK (score_total BETWEEN 0 AND 100),
  exception_reason TEXT,
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'done_manual', 'failed')),
  published_urn TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX studio_interactions_week ON studio_interactions(user_id, week_start);

CREATE TABLE studio_received_comments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  draft_id TEXT NOT NULL REFERENCES studio_drafts(id) ON DELETE CASCADE,
  comment_urn TEXT NOT NULL,
  content BLOB NOT NULL,
  commented_at TEXT NOT NULL,
  replied INTEGER NOT NULL DEFAULT 0 CHECK (replied IN (0, 1)),
  fetched_at TEXT NOT NULL,
  UNIQUE (user_id, comment_urn)
);
CREATE INDEX studio_received_draft ON studio_received_comments(user_id, draft_id);

CREATE TABLE studio_metrics (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  draft_id TEXT NOT NULL REFERENCES studio_drafts(id) ON DELETE CASCADE,
  read_at TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('publora', 'apify')),
  impressions INTEGER,
  members_reached INTEGER,
  reactions INTEGER,
  comments INTEGER,
  reshares INTEGER
);
CREATE INDEX studio_metrics_draft ON studio_metrics(user_id, draft_id);

CREATE TABLE studio_engagers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  draft_id TEXT NOT NULL REFERENCES studio_drafts(id) ON DELETE CASCADE,
  content BLOB NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('liker', 'commenter', 'both')),
  class TEXT NOT NULL CHECK (class IN ('peer', 'recruiter', 'buyer', 'other', 'unknown')),
  class_reason TEXT NOT NULL,
  class_source TEXT NOT NULL CHECK (class_source IN ('rules', 'ai', 'user')),
  fetched_at TEXT NOT NULL
);
CREATE INDEX studio_engagers_draft ON studio_engagers(user_id, draft_id);
`;

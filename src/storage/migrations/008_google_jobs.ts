// 005, Google Empleos como séptimo portal (data-model.md). SQLite no deja cambiar un CHECK: se reconstruye `portals`
// para aceptar `google_jobs` y sumar `selected_by_default` (Google Empleos no queda elegido para nadie: gasta Apify).
// `user_portal_selection` y `portal_health_events` apuntan a `portals`: esta migración corre con las claves foráneas
// apagadas (`foreignKeysOff` en db.ts) para que el DROP TABLE no falle ni toque a las hijas.
export const MIGRATION_008 = `
CREATE TABLE portals_new (
  id TEXT PRIMARY KEY CHECK (id IN ('occ', 'hireline', 'indeed', 'michael_page', 'computrabajo', 'linkedin', 'google_jobs')),
  name TEXT NOT NULL,
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  requires_connection TEXT CHECK (requires_connection IS NULL OR requires_connection = 'apify'),
  selected_by_default INTEGER NOT NULL DEFAULT 1 CHECK (selected_by_default IN (0, 1))
);
INSERT INTO portals_new (id, name, active, requires_connection, selected_by_default)
  SELECT id, name, active, requires_connection, 1 FROM portals;
INSERT INTO portals_new (id, name, active, requires_connection, selected_by_default)
  VALUES ('google_jobs', 'Google Empleos', 1, 'apify', 0);
DROP TABLE portals;
ALTER TABLE portals_new RENAME TO portals;

ALTER TABLE vacancies ADD COLUMN via TEXT;
ALTER TABLE vacancies ADD COLUMN fallback_link TEXT;
`;

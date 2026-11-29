// Hora en que empezó a calcularse el ranking: el panel de Buscar muestra cuánto lleva la IA trabajando.
export const MIGRATION_004 = `
ALTER TABLE search_jobs ADD COLUMN ranking_started_at TEXT;
`;

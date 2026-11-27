// T104a: OCC se lee con el actor de Apify del usuario; la lectura directa queda solo como respaldo.
export const MIGRATION_003 = `
UPDATE portals SET requires_connection = 'apify' WHERE id = 'occ';
`;

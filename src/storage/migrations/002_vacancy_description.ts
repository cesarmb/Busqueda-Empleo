// La descripción leída se guarda para clasificar el inglés y para recalcular el ranking después (FR-017).
export const MIGRATION_002 = `
ALTER TABLE vacancies ADD COLUMN description TEXT;
`;

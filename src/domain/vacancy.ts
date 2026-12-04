export type PortalId =
  | "occ"
  | "hireline"
  | "indeed"
  | "michael_page"
  | "computrabajo"
  | "linkedin"
  | "google_jobs";

export const PORTAL_IDS: readonly PortalId[] = [
  "occ",
  "hireline",
  "indeed",
  "michael_page",
  "computrabajo",
  "linkedin",
  "google_jobs",
];

export type VacancyModality = "Presencial" | "Híbrido" | "Remoto" | "No especifica" | "No verificado";

/** Vacante ya normalizada por el dominio (antes de guardarse). */
export interface Vacancy {
  readonly title: string;
  readonly company: string;
  readonly link: string;
  readonly modality: VacancyModality;
  readonly location: string;
  /** null = "Sueldo no publicado". */
  readonly salary: string | null;
  /** AAAA-MM-DD o "Hace ~N semanas". */
  readonly publishedOn: string;
  readonly publishedApprox: boolean;
  readonly topic: string;
  readonly english: string;
  readonly portals: readonly PortalId[];
  readonly applicants: number | null;
  /** null si solo se leyó la tarjeta. */
  readonly description: string | null;
  /** 005: bolsa por la que llegó a Google Empleos ("JobLeads", "LinkedIn"…); ausente en los demás portales. */
  readonly via?: string | null;
  /** 005: búsqueda de la vacante en Google Empleos, como respaldo del enlace principal. */
  readonly fallbackLink?: string | null;
}

export function isPortalId(value: string): value is PortalId {
  return (PORTAL_IDS as readonly string[]).includes(value);
}

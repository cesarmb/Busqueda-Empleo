// Rúbrica propia de la Fase 0 (006, research R1 y R2): 12 criterios que suman 100, con los pesos confirmados en la
// spec. Los textos son del portal, en español.
//
// Atribución: algunas ideas generales vienen de la skill linkedin-profile-optimizer de Sergey Bulaev (licencia MIT):
// el titular como "qué haces · para quién · qué resultado", la apertura del acerca de, los logros con números en la
// experiencia y los destacados como pruebas. De la skill li-profile no se toma nada: no tiene licencia.
import { createHash } from "node:crypto";
import type { BannerChecks, PhotoChecks, ProfileInput } from "./profile-input.js";

export type AiCriterionId =
  | "headline"
  | "about_open"
  | "about_body"
  | "current_role"
  | "experience"
  | "featured"
  | "skills"
  | "target_fit"
  | "recommendations";

export type CriterionId = AiCriterionId | "photo" | "banner" | "custom_url";

export interface Criterion {
  readonly id: CriterionId;
  readonly name: string;
  readonly max: number;
  readonly method: "ai" | "checkbox" | "rule";
  /** Qué pide para la calificación completa. */
  readonly fullMarks: string;
  /** Por qué importa. */
  readonly why: string;
}

export const PROFILE_RUBRIC: readonly Criterion[] = [
  {
    id: "headline",
    name: "Titular",
    max: 14,
    method: "ai",
    fullMarks:
      "Dice qué haces, para quién y un resultado concreto, con las palabras que busca un reclutador de tu objetivo.",
    why: "Aparece junto a tu nombre en búsquedas, comentarios e invitaciones: decide si alguien abre tu perfil.",
  },
  {
    id: "about_open",
    name: "Apertura del acerca de",
    max: 10,
    method: "ai",
    fullMarks:
      "Las dos primeras líneas enganchan solas: un problema que resuelves o un logro con número, sin presentarte como un CV.",
    why: "LinkedIn corta el acerca de tras unas líneas; si no enganchan, nadie pulsa ver más.",
  },
  {
    id: "about_body",
    name: "Cuerpo del acerca de",
    max: 10,
    method: "ai",
    fullMarks:
      "Cuenta en primera persona qué haces, con dos o tres pruebas concretas, y cierra diciendo qué buscas o cómo contactarte.",
    why: "Es donde quien ya se interesó decide si te escribe.",
  },
  {
    id: "current_role",
    name: "Puesto actual",
    max: 10,
    method: "ai",
    fullMarks: "El título es claro y la descripción tiene logros medibles, no solo tareas.",
    why: "Es la experiencia que más se lee y la que más pesa en la búsqueda de reclutadores.",
  },
  {
    id: "experience",
    name: "Experiencias recientes",
    max: 10,
    method: "ai",
    fullMarks:
      "Cada experiencia muestra un resultado con número y la tecnología o el área en que lo lograste.",
    why: "Demuestra que lo que dice el titular ya lo hiciste antes.",
  },
  {
    id: "featured",
    name: "Destacados",
    max: 8,
    method: "ai",
    fullMarks: "Muestran pruebas de tu trabajo (un proyecto, una charla, un post) que apoyan tu objetivo.",
    why: "Son lo único visual arriba del perfil: una prueba vale más que una descripción.",
  },
  {
    id: "skills",
    name: "Aptitudes",
    max: 8,
    method: "ai",
    fullMarks: "Las primeras aptitudes son las de tu objetivo, sin relleno genérico.",
    why: "Los filtros de los reclutadores buscan por aptitudes.",
  },
  {
    id: "target_fit",
    name: "Coherencia con tu objetivo",
    max: 8,
    method: "ai",
    fullMarks: "Titular, acerca de, puesto actual y aptitudes apuntan al mismo puesto o tema que buscas.",
    why: "Un perfil que apunta a varias cosas no aparece en ninguna búsqueda.",
  },
  {
    id: "recommendations",
    name: "Recomendaciones",
    max: 6,
    method: "ai",
    fullMarks: "Al menos dos recomendaciones recientes que mencionan un resultado concreto de tu trabajo.",
    why: "Es lo que otros dicen de ti: confirma lo que tú dices.",
  },
  {
    id: "photo",
    name: "Foto",
    max: 6,
    method: "checkbox",
    fullMarks: "Se ve tu cara, es reciente y el fondo no distrae.",
    why: "Los perfiles con una foto clara reciben más visitas y respuestas.",
  },
  {
    id: "banner",
    name: "Banner",
    max: 6,
    method: "checkbox",
    fullMarks: "Tiene una frase que dice qué haces o para quién, y no es el fondo por defecto.",
    why: "Es el espacio más grande del perfil; vacío, se desperdicia.",
  },
  {
    id: "custom_url",
    name: "URL personalizada",
    max: 4,
    method: "rule",
    fullMarks: "Tu URL es linkedin.com/in/tu-nombre, sin los números que asigna LinkedIn.",
    why: "Se ve cuidada en tu CV y en tu firma, y es fácil de compartir.",
  },
];

export const RUBRIC_INDEX: ReadonlyMap<CriterionId, number> = new Map(
  PROFILE_RUBRIC.map((c, i) => [c.id, i]),
);

export function criterionOf(id: CriterionId): Criterion {
  const c = PROFILE_RUBRIC[RUBRIC_INDEX.get(id) ?? -1];
  if (c === undefined) throw new Error(`Criterio desconocido: ${id}`);
  return c;
}

/** Casillas de la foto (research R2): 2 puntos cada una. */
export const PHOTO_CHECKS: readonly { readonly key: keyof PhotoChecks; readonly label: string }[] = [
  { key: "face", label: "Se ve mi cara, ocupa la mayor parte del recuadro" },
  { key: "recent", label: "Es de los últimos dos años" },
  { key: "background", label: "El fondo no distrae" },
];

/** Casillas del banner (research R2): 3 puntos cada una. */
export const BANNER_CHECKS: readonly { readonly key: keyof BannerChecks; readonly label: string }[] = [
  { key: "message", label: "Tiene una frase que dice qué hago o para quién" },
  { key: "custom", label: "No es el fondo por defecto ni una foto genérica" },
];

export function scorePhoto(photo: PhotoChecks): number {
  return PHOTO_CHECKS.filter((c) => photo[c.key]).length * 2;
}

export function scoreBanner(banner: BannerChecks): number {
  return BANNER_CHECKS.filter((c) => banner[c.key]).length * 3;
}

const PROFILE_URL = /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([^/?#\s]+)\/?(?:[?#]\S*)?$/i;
/** Sufijo que asigna LinkedIn: 6 o más caracteres hexadecimales con al menos un dígito, al final del id. */
const ASSIGNED_SUFFIX = /(?:^|-)(?=[0-9a-f]*\d)[0-9a-f]{6,}$/i;

/** 4 si la URL es personalizada; 0 si falta, no es de un perfil o trae el sufijo que asigna LinkedIn. */
export function scoreCustomUrl(url: string): number {
  const id = PROFILE_URL.exec(url.trim().replace(/^(https?:\/\/)?www\./i, "$1"))?.[1];
  if (id === undefined) return 0;
  return ASSIGNED_SUFFIX.test(id) ? 0 : 4;
}

/** Arreglar primero: más puntos perdidos primero; en un empate, el orden de la rúbrica. */
export function fixFirst<T extends { readonly id: CriterionId; readonly points: number }>(
  criteria: readonly T[],
): T[] {
  const lost = (c: T) => criterionOf(c.id).max - c.points;
  return [...criteria].sort(
    (a, b) => lost(b) - lost(a) || (RUBRIC_INDEX.get(a.id) ?? 0) - (RUBRIC_INDEX.get(b.id) ?? 0),
  );
}

/** Huella del perfil (research R9): cambia con cualquier letra o casilla, no con espacios en los extremos. */
export function profileHash(profile: ProfileInput): string {
  const t = (s: string) => s.trim();
  const normalized = {
    target: t(profile.target),
    headline: t(profile.headline),
    about: t(profile.about),
    currentRole: t(profile.currentRole),
    experiences: profile.experiences.map(t),
    featured: t(profile.featured),
    skills: t(profile.skills),
    url: t(profile.url),
    recommendations: t(profile.recommendations),
    photo: [profile.photo.face, profile.photo.recent, profile.photo.background],
    banner: [profile.banner.message, profile.banner.custom],
  };
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

/** Límites de LinkedIn de cada sección con propuesta (research R5). */
export const SECTION_LIMITS = {
  headline: 220,
  about: 2600,
  current_role: 2000,
  experience: 2000,
  featured: 500,
  skills: 1000,
} as const;

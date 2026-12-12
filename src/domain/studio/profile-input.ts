// Fase 0 del estudio (006, data-model.md): lo que la persona pega de su perfil de LinkedIn. Se limpia y se valida antes
// de guardarse; si algo excede su límite no se guarda nada y se dice qué campo fue.

export interface PhotoChecks {
  readonly face: boolean;
  readonly recent: boolean;
  readonly background: boolean;
}

export interface BannerChecks {
  readonly message: boolean;
  readonly custom: boolean;
}

export interface ProfileInput {
  /** Puesto o tema que busca la persona; obligatorio para calificar. */
  readonly target: string;
  readonly headline: string;
  readonly about: string;
  readonly currentRole: string;
  /** Hasta 3, solo las que traen texto. */
  readonly experiences: readonly string[];
  readonly featured: string;
  readonly skills: string;
  readonly url: string;
  readonly recommendations: string;
  readonly photo: PhotoChecks;
  readonly banner: BannerChecks;
}

export interface RawProfile {
  readonly target?: string | undefined;
  readonly headline?: string | undefined;
  readonly about?: string | undefined;
  readonly currentRole?: string | undefined;
  readonly experiences?: readonly (string | undefined)[];
  readonly featured?: string | undefined;
  readonly skills?: string | undefined;
  readonly url?: string | undefined;
  readonly recommendations?: string | undefined;
  readonly photo?: Partial<PhotoChecks>;
  readonly banner?: Partial<BannerChecks>;
}

export const MAX_EXPERIENCES = 3;

/** Límites del formulario: el de LinkedIn más margen (data-model.md). */
export const PROFILE_FIELD_LIMITS = {
  target: 200,
  headline: 300,
  about: 3000,
  currentRole: 2500,
  experience: 2500,
  featured: 1000,
  skills: 1500,
  url: 200,
  recommendations: 4000,
} as const;

const FIELD_NAMES = {
  target: "El puesto o tema que buscas",
  headline: "El titular",
  about: "El acerca de",
  currentRole: "El puesto actual",
  featured: "Los destacados",
  skills: "Las aptitudes",
  url: "La URL del perfil",
  recommendations: "Las recomendaciones",
} as const;

export function emptyProfile(): ProfileInput {
  return {
    target: "",
    headline: "",
    about: "",
    currentRole: "",
    experiences: [],
    featured: "",
    skills: "",
    url: "",
    recommendations: "",
    photo: { face: false, recent: false, background: false },
    banner: { message: false, custom: false },
  };
}

/** Recorta y quita caracteres de control salvo saltos de línea y tabuladores. */
export function cleanField(value: string | undefined): string {
  return (
    (value ?? "")
      .replace(/\r\n?/g, "\n")
      // Cualquier carácter de control (\p{Cc}) que no sea salto de línea ni tabulador.
      .replace(/[^\P{Cc}\n\t]/gu, "")
      .trim()
  );
}

const thousands = (n: number) => n.toLocaleString("en-US");

export type ProfileValidation =
  | { readonly ok: true; readonly value: ProfileInput }
  | { readonly ok: false; readonly message: string };

export function validateProfileInput(raw: RawProfile): ProfileValidation {
  const fields = {
    target: cleanField(raw.target),
    headline: cleanField(raw.headline),
    about: cleanField(raw.about),
    currentRole: cleanField(raw.currentRole),
    featured: cleanField(raw.featured),
    skills: cleanField(raw.skills),
    url: cleanField(raw.url),
    recommendations: cleanField(raw.recommendations),
  };
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    const limit = PROFILE_FIELD_LIMITS[key];
    if (fields[key].length > limit)
      return { ok: false, message: `${FIELD_NAMES[key]} no puede pasar de ${thousands(limit)} caracteres.` };
  }
  const experiences = (raw.experiences ?? []).map(cleanField).filter((e) => e !== "");
  if (experiences.length > MAX_EXPERIENCES)
    return { ok: false, message: `Puedes pegar hasta ${MAX_EXPERIENCES} experiencias.` };
  const tooLong = experiences.findIndex((e) => e.length > PROFILE_FIELD_LIMITS.experience);
  if (tooLong >= 0)
    return {
      ok: false,
      message: `La experiencia ${tooLong + 1} no puede pasar de ${thousands(PROFILE_FIELD_LIMITS.experience)} caracteres.`,
    };
  return {
    ok: true,
    value: {
      ...fields,
      experiences,
      photo: {
        face: raw.photo?.face === true,
        recent: raw.photo?.recent === true,
        background: raw.photo?.background === true,
      },
      banner: { message: raw.banner?.message === true, custom: raw.banner?.custom === true },
    },
  };
}

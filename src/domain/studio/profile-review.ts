// La reseña del perfil (006, contracts/studio-writer-profile.md y data-model.md). La salida de la IA se valida entera
// y, si algo falla, se rechaza toda (FR-008). El total lo calcula siempre el portal, sumando los 12 criterios.
import { cleanMechanical } from "../../shared/humanizer/clean.js";
import { scoreComment } from "../../shared/humanizer/comment-score.js";
import { scoreText } from "../../shared/humanizer/score.js";
import type { AiProvider } from "../ranking-provider.js";
import type { ProfileInput } from "./profile-input.js";
import {
  type AiCriterionId,
  BANNER_CHECKS,
  type CriterionId,
  criterionOf,
  PHOTO_CHECKS,
  PROFILE_RUBRIC,
  profileHash,
  SECTION_LIMITS,
  scoreBanner,
  scoreCustomUrl,
  scorePhoto,
} from "./profile-rubric.js";
import type { ProfileScoreRequest, ProfileTextSection } from "./writer-port.js";

export interface ProfileCriterionScore {
  readonly id: CriterionId;
  readonly points: number;
  /** Lo que falta para la calificación completa; vacío si está completa. */
  readonly missing: string;
  readonly why: string;
}

export type ProposalSection =
  | "headline"
  | "about"
  | "current_role"
  | "experience_1"
  | "experience_2"
  | "experience_3"
  | "featured"
  | "skills";

export interface ProfileProposal {
  readonly section: ProposalSection;
  readonly current: string;
  /** Vacío cuando la propuesta tiene `error`. */
  readonly text: string;
  /** Calificación del humanizador (0 a 100). */
  readonly humanScore: number | null;
  readonly error?: string;
}

/** Lo que guarda el portal de la última calificación de cada persona. */
export interface ProfileReview {
  readonly profileHash: string;
  readonly total: number;
  readonly previousTotal: number | null;
  /** "rules" cuando no había texto y se calificó solo por reglas, sin IA. */
  readonly provider: AiProvider | "rules";
  readonly scoredAt: string;
  /** Los 12, en el orden de la rúbrica. */
  readonly criteria: readonly ProfileCriterionScore[];
  readonly proposals: readonly ProfileProposal[] | null;
  readonly proposedAt: string | null;
}

export type Validation<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: string };

export const AI_CRITERIA: readonly AiCriterionId[] = PROFILE_RUBRIC.filter((c) => c.method === "ai").map(
  (c) => c.id as AiCriterionId,
);

export const MAX_NOTE = 300;
export const EMPTY_SECTION_NOTE = "No pegaste esta sección.";

export interface AiCriterionScore extends ProfileCriterionScore {
  readonly id: AiCriterionId;
}

function parseObject(text: string): Record<string, unknown> | undefined {
  try {
    const data: unknown = JSON.parse(text);
    return typeof data === "object" && data !== null && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

const note = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const t = value.trim();
  return t.length >= 1 && t.length <= MAX_NOTE ? t : undefined;
};

/** Valida la calificación de la IA: exactamente los 9 criterios, enteros en rango y notas de 1 a 300 caracteres. */
export function validateScore(text: string): Validation<readonly AiCriterionScore[]> {
  const data = parseObject(text);
  if (data === undefined) return { ok: false, reason: "La respuesta no es un objeto JSON" };
  const list = data.criteria;
  if (!Array.isArray(list) || list.length !== AI_CRITERIA.length)
    return { ok: false, reason: `Se esperaban ${AI_CRITERIA.length} criterios` };
  const seen = new Set<string>();
  const out: AiCriterionScore[] = [];
  for (const item of list) {
    const c = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const id = c.id;
    if (typeof id !== "string" || !(AI_CRITERIA as readonly string[]).includes(id))
      return { ok: false, reason: "Un criterio no es de la IA" };
    if (seen.has(id)) return { ok: false, reason: "Un criterio viene repetido" };
    seen.add(id);
    const max = criterionOf(id as AiCriterionId).max;
    if (typeof c.points !== "number" || !Number.isInteger(c.points) || c.points < 0 || c.points > max)
      return { ok: false, reason: `Los puntos de ${id} no son un entero de 0 a ${max}` };
    const missing = note(c.missing);
    const why = note(c.why);
    if (missing === undefined || why === undefined)
      return { ok: false, reason: `Las notas de ${id} no miden de 1 a ${MAX_NOTE}` };
    out.push({ id: id as AiCriterionId, points: c.points, missing, why });
  }
  return { ok: true, value: out };
}

/** Si el criterio de la IA tiene texto que calificar. */
export function aiCriterionHasText(id: AiCriterionId, p: ProfileInput): boolean {
  switch (id) {
    case "headline":
      return p.headline !== "";
    case "about_open":
    case "about_body":
      return p.about !== "";
    case "current_role":
      return p.currentRole !== "";
    case "experience":
      return p.experiences.length > 0;
    case "featured":
      return p.featured !== "";
    case "skills":
      return p.skills !== "";
    case "recommendations":
      return p.recommendations !== "";
    case "target_fit":
      return [p.headline, p.about, p.currentRole, p.skills].some((s) => s !== "");
  }
}

/** Si hay algo que la IA deba calificar; sin texto, se califica solo por reglas y no se llama a la IA. */
export function hasTextSections(profile: ProfileInput): boolean {
  return AI_CRITERIA.some((id) => aiCriterionHasText(id, profile));
}

function checkboxNote(labels: readonly string[]): string {
  return labels.length === 0 ? "" : `Falta: ${labels.join("; ")}.`;
}

function ruleScores(profile: ProfileInput): ProfileCriterionScore[] {
  const url = scoreCustomUrl(profile.url);
  return [
    {
      id: "photo",
      points: scorePhoto(profile.photo),
      missing: checkboxNote(
        PHOTO_CHECKS.filter((c) => !profile.photo[c.key]).map((c) => c.label.toLowerCase()),
      ),
      why: criterionOf("photo").why,
    },
    {
      id: "banner",
      points: scoreBanner(profile.banner),
      missing: checkboxNote(
        BANNER_CHECKS.filter((c) => !profile.banner[c.key]).map((c) => c.label.toLowerCase()),
      ),
      why: criterionOf("banner").why,
    },
    {
      id: "custom_url",
      points: url,
      missing:
        url > 0
          ? ""
          : profile.url === ""
            ? "Pega la URL de tu perfil."
            : "Personaliza tu URL en LinkedIn: quita los números y letras que asignó LinkedIn al final.",
      why: criterionOf("custom_url").why,
    },
  ];
}

/**
 * Junta los 9 criterios de la IA con foto, banner y URL. Un criterio de IA sin texto vale 0 con su nota, diga lo que
 * diga la IA. `ai` es null solo si no hay ninguna sección de texto.
 */
export function buildReview(
  profile: ProfileInput,
  ai: readonly AiCriterionScore[] | null,
): { readonly criteria: readonly ProfileCriterionScore[]; readonly total: number } {
  if (ai === null && hasTextSections(profile))
    throw new Error("Hay secciones de texto y faltan las calificaciones de la IA");
  const fromAi = AI_CRITERIA.map((id): ProfileCriterionScore => {
    if (!aiCriterionHasText(id, profile))
      return { id, points: 0, missing: EMPTY_SECTION_NOTE, why: criterionOf(id).why };
    const scored = ai?.find((s) => s.id === id);
    if (scored === undefined) throw new Error(`Falta la calificación de ${id}`);
    return scored;
  });
  const criteria = [...fromAi, ...ruleScores(profile)];
  return { criteria, total: criteria.reduce((sum, c) => sum + c.points, 0) };
}

/** La reseña está desactualizada si el perfil cambió desde que se calificó (research R9). */
export function isStale(reviewHash: string, profile: ProfileInput): boolean {
  return reviewHash !== profileHash(profile);
}

/** El pedido de calificación: el objetivo, solo las secciones con texto y los 9 criterios de la IA. */
export function scoreRequestFor(profile: ProfileInput): ProfileScoreRequest {
  const candidates: [ProfileTextSection, string][] = [
    ["headline", profile.headline],
    ["about", profile.about],
    ["current_role", profile.currentRole],
    ["experience", profile.experiences.map((e, i) => `${i + 1}. ${e}`).join("\n\n")],
    ["featured", profile.featured],
    ["skills", profile.skills],
    ["recommendations", profile.recommendations],
  ];
  return {
    target: profile.target,
    sections: candidates.filter(([, text]) => text !== "").map(([id, text]) => ({ id, text })),
    criteria: AI_CRITERIA.map((id) => {
      const c = criterionOf(id);
      return { id, max: c.max, fullMarks: c.fullMarks };
    }),
  };
}

// ---------- Propuestas (contracts/studio-writer-profile.md, proposeProfile) ----------

/** Una sección que se le pide a la IA: su texto actual, lo que le falta y su límite. */
export interface ProposalTarget {
  readonly section: ProposalSection;
  readonly current: string;
  readonly missing: string;
  readonly limit: number;
}

export const PROPOSAL_SECTIONS: readonly ProposalSection[] = [
  "headline",
  "about",
  "current_role",
  "experience_1",
  "experience_2",
  "experience_3",
  "featured",
  "skills",
];

export const PROPOSAL_OVER_LIMIT = "La IA se pasó del límite; vuelve a proponer.";
export const PROPOSAL_EMPTY = "La IA no propuso texto para esta sección; vuelve a proponer.";

/** Secciones cortas: se puntúan como comentario. Las largas, como post. */
const SHORT_SECTIONS: ReadonlySet<ProposalSection> = new Set([
  "headline",
  "current_role",
  "featured",
  "skills",
]);

/**
 * Las secciones con puntos perdidos que admiten propuesta y tienen texto. Nunca URL, foto, banner, recomendaciones
 * ni target_fit: esas no se reescriben con IA.
 */
export function proposableSections(
  profile: ProfileInput,
  criteria: readonly ProfileCriterionScore[],
): ProposalTarget[] {
  const lost = (id: CriterionId) => {
    const c = criteria.find((x) => x.id === id);
    return c !== undefined && c.points < criterionOf(id).max ? [c.missing] : [];
  };
  const target = (section: ProposalSection, current: string, missing: string[], limit: number) =>
    current === "" || missing.length === 0 ? [] : [{ section, current, missing: missing.join(" "), limit }];
  const experience = lost("experience");
  return [
    ...target("headline", profile.headline, lost("headline"), SECTION_LIMITS.headline),
    ...target("about", profile.about, [...lost("about_open"), ...lost("about_body")], SECTION_LIMITS.about),
    ...target("current_role", profile.currentRole, lost("current_role"), SECTION_LIMITS.current_role),
    ...profile.experiences.flatMap((text, i) =>
      target(PROPOSAL_SECTIONS[3 + i] as ProposalSection, text, experience, SECTION_LIMITS.experience),
    ),
    ...target("featured", profile.featured, lost("featured"), SECTION_LIMITS.featured),
    ...target("skills", profile.skills, lost("skills"), SECTION_LIMITS.skills),
  ];
}

/**
 * Valida las propuestas: solo las secciones pedidas, cada una una vez (gana la primera). Cada texto se limpia; si
 * queda vacío o se pasa del límite lleva su error y las demás siguen. Sin ninguna válida, se rechaza todo.
 */
export function validateProposals(
  text: string,
  requested: readonly ProposalTarget[],
): Validation<readonly ProfileProposal[]> {
  const data = parseObject(text);
  if (data === undefined || !Array.isArray(data.proposals))
    return { ok: false, reason: "La respuesta no trae propuestas" };
  const found = new Map<ProposalSection, ProfileProposal>();
  for (const item of data.proposals) {
    const p = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const asked = requested.find((r) => r.section === p.section);
    if (asked === undefined || found.has(asked.section) || typeof p.text !== "string") continue;
    const clean = cleanMechanical(p.text).trim();
    const error =
      clean === "" ? PROPOSAL_EMPTY : clean.length > asked.limit ? PROPOSAL_OVER_LIMIT : undefined;
    found.set(
      asked.section,
      error !== undefined
        ? { section: asked.section, current: asked.current, text: "", humanScore: null, error }
        : {
            section: asked.section,
            current: asked.current,
            text: clean,
            humanScore: SHORT_SECTIONS.has(asked.section)
              ? scoreComment(clean).total
              : scoreText(clean).total,
          },
    );
  }
  const out = requested.flatMap((r) => {
    const p = found.get(r.section);
    return p === undefined ? [] : [p];
  });
  if (!out.some((p) => p.error === undefined))
    return { ok: false, reason: "No llegó ninguna propuesta válida" };
  return { ok: true, value: out };
}

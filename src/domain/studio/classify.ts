// Clasificar a quien interactuó con un post propio (003, FR-022, FR-024; research R10), con reglas propias sobre su
// titular, en español y en inglés. Escritas para este proyecto: nada del paquete li-* ni de linkedin-engager-analytics.
// El orden importa: reclutar gana sobre dirigir (un Talent Manager recluta) y dirigir sobre el oficio (un Engineering
// Manager decide a quién contratar).
import type { AccountGroup, Engager, EngagerClass } from "./types.js";

interface Rule {
  readonly class: Exclude<EngagerClass, "other" | "unknown">;
  /** Patrones sobre el titular en minúsculas y sin acentos; la etiqueta es lo que se muestra como motivo. */
  readonly words: readonly (readonly [label: string, pattern: RegExp])[];
}

const w = (label: string, pattern?: RegExp) => [label, pattern ?? new RegExp(`\\b${label}\\b`)] as const;

const RULES: readonly Rule[] = [
  {
    class: "recruiter",
    words: [
      w("recruiter"),
      w("recruitment"),
      w("reclutador", /\breclut\w*/),
      w("talent", /\btalent\w*/),
      w("headhunter", /\bhead ?hunt\w*/),
      w("rrhh"),
      w("recursos humanos"),
      w("human resources"),
      w("hr"),
      w("people & culture", /\bpeople (&|and) culture\b/),
      w("sourcer"),
      w("atraccion de talento", /\batraccion de\b/),
      w("seleccion", /\bseleccion de personal\b|\breclutamiento y seleccion\b/),
    ],
  },
  {
    class: "buyer",
    words: [
      w("cto"),
      w("ceo"),
      w("cio"),
      w("coo"),
      w("chief", /\bchief \w+ officer\b|\bchief\b/),
      w("founder", /\b(co-?)?founder\b/),
      w("fundador", /\b(co)?fundador(a)?\b/),
      w("director", /\b(sub)?director(a)?\b/),
      w("head of"),
      w("vp", /\bvp\b|\bvice ?president\b|\bvicepresident\w*/),
      w("gerente"),
      w("manager"),
      w("dueño", /\bduen[oa]\b/),
      w("owner", /\b(business )?owner\b/),
      w("product owner"),
      w("lider de producto"),
    ],
  },
  {
    class: "peer",
    words: [
      w("developer"),
      w("desarrollador", /\bdesarrollador(a)?\b/),
      w("engineer"),
      w("ingeniero", /\bingenier[oa]\b/),
      w("programador", /\bprogramador(a)?\b/),
      w("architect"),
      w("arquitecto", /\barquitect[oa]\b/),
      w("devops"),
      w("sre", /\bsre\b|\bsite reliability\b/),
      w("qa"),
      w("tester"),
      w("full stack", /\bfull[ -]?stack\b/),
      w("backend", /\bback[ -]?end\b/),
      w("frontend", /\bfront[ -]?end\b/),
      w("tech lead", /\btech lead\b/),
      w("software"),
      w("data engineer"),
      w("machine learning"),
    ],
  },
];

const normalize = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();

export interface Classification {
  readonly class: EngagerClass;
  readonly reason: string;
}

export function classifyHeadline(headline: string, company?: string | null): Classification {
  void company;
  const text = normalize(headline);
  for (const rule of RULES) {
    const hit = rule.words.find(([, pattern]) => pattern.test(text));
    if (hit !== undefined) return { class: rule.class, reason: `titular contiene "${hit[0]}"` };
  }
  return { class: "unknown", reason: "el titular no dice si recluta, dirige o hace tecnología" };
}

/** El grupo de las cuentas del plan en que entra cada clase (FR-025); sin clasificar no entra. */
export function groupFor(value: EngagerClass): AccountGroup | null {
  if (value === "recruiter" || value === "buyer") return "buyer";
  if (value === "peer") return "peer";
  if (value === "other") return "reach";
  return null;
}

export const MAX_FOLLOW_UPS = 10;

const PRIORITY: Readonly<Record<EngagerClass, number>> = {
  recruiter: 0,
  buyer: 1,
  peer: 2,
  other: 9,
  unknown: 9,
};
const ACTION: Readonly<Record<EngagerClass, string>> = {
  recruiter: "Escríbele",
  buyer: "Agrégala a tus cuentas",
  peer: "Conecta",
  other: "",
  unknown: "",
};

export interface FollowUp {
  readonly engager: Engager;
  readonly action: string;
}

/** Hasta 10 personas para seguir (FR-024): reclutadores, posibles clientes y colegas; quien comentó va primero. */
export function suggestFollowUps(engagers: readonly Engager[]): FollowUp[] {
  return engagers
    .filter((e) => PRIORITY[e.class] < 9)
    .map((e, index) => ({ e, index }))
    .sort(
      (a, b) =>
        PRIORITY[a.e.class] - PRIORITY[b.e.class] ||
        Number(a.e.kind === "liker") - Number(b.e.kind === "liker") ||
        a.index - b.index,
    )
    .slice(0, MAX_FOLLOW_UPS)
    .map(({ e }) => ({ engager: e, action: ACTION[e.class] }));
}

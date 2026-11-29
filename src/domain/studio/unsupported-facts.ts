// Datos sin respaldo (002, FR-016, research R11): cifras, porcentajes, montos y nombres propios del borrador que no
// aparecen en la idea, la voz ni las historias. No se borran: se muestran para que la persona los corrija o confirme.

const NUMBER = /[$€]?\p{N}[\p{N},.]*(?:\s?%)?/gu;
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’]*/gu;

/** Términos de uso diario en un post de empleo: no son datos que haya que respaldar. */
const COMMON_TERMS = new Set(
  "cv ia ai api apis ceo cto cfo coo rh hr ti it pdf url ux ui qa kpi kpis okr okrs b2b b2c saas linkedin".split(
    " ",
  ),
);

/** 1,200 y 1200 son el mismo dato; 40 % y 40% también. */
function normalizeNumber(token: string): string {
  return token
    .replace(/[$€\s,]/g, "")
    .replace(/\.(?=\d{3}\b)/g, "")
    .replace(/\.$/, "");
}

function numbersIn(text: string): string[] {
  return [...text.matchAll(NUMBER)].map((m) => normalizeNumber(m[0]));
}

/** Nombres propios: palabras con mayúscula que no abren una frase, y siglas. */
function namesIn(text: string): string[] {
  const out: string[] = [];
  let last = 0;
  let atStart = true;
  for (const m of text.matchAll(WORD)) {
    if (/[.!?…¿¡\n]/.test(text.slice(last, m.index))) atStart = true;
    const word = m[0];
    const isName = /^\p{Lu}{2,}$/u.test(word) || (!atStart && /^\p{Lu}/u.test(word));
    if (!/\p{N}/u.test(word) && isName && !COMMON_TERMS.has(word.toLowerCase())) {
      out.push(word);
    }
    atStart = false;
    last = m.index + word.length;
  }
  return out;
}

export function findUnsupported(draft: string, sources: readonly string[]): string[] {
  const known = sources.join("\n");
  const knownNumbers = new Set(numbersIn(known));
  const knownText = known.toLowerCase();
  const found: { readonly at: number; readonly value: string }[] = [];
  const seen = new Set<string>();
  const add = (at: number, value: string, key: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ at, value });
  };
  for (const m of draft.matchAll(NUMBER)) {
    const value = m[0].replace(/\.$/, "").trim();
    const key = normalizeNumber(value);
    if (!knownNumbers.has(key)) add(m.index, value, `n:${key}`);
  }
  let from = 0;
  for (const name of namesIn(draft)) {
    const at = draft.indexOf(name, from);
    from = at + name.length;
    if (!knownText.includes(name.toLowerCase())) add(at, name, `w:${name.toLowerCase()}`);
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.value);
}

// 006, contracts/studio-writer-profile.md y data-model.md: la salida de la IA se valida entera (FR-008) y la reseña
// junta los 9 criterios de la IA con foto, banner y URL por reglas; el total siempre lo calcula el portal.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyProfile, type ProfileInput } from "../../../../src/domain/studio/profile-input.js";
import {
  buildReview,
  EMPTY_SECTION_NOTE,
  hasTextSections,
  isStale,
  PROPOSAL_OVER_LIMIT,
  proposableSections,
  validateProposals,
  validateScore,
} from "../../../../src/domain/studio/profile-review.js";
import { profileHash } from "../../../../src/domain/studio/profile-rubric.js";
import { fixtureJson, fixtureText } from "../../../helpers/fixture.js";

const profile = fixtureJson<ProfileInput>("studio-profile/profile-es.json");

const valid = () => {
  const r = validateScore(fixtureText("studio-profile/score-valid.json"));
  if (!r.ok) throw new Error(r.reason);
  return r.value;
};

describe("validateScore", () => {
  it("acepta los 9 criterios de la IA", () => {
    const scores = valid();
    assert.equal(scores.length, 9);
    assert.equal(scores.find((s) => s.id === "headline")?.points, 5);
  });

  for (const name of [
    "score-extra-id",
    "score-missing-id",
    "score-out-of-range",
    "score-float",
    "score-long-why",
  ]) {
    it(`rechaza ${name}`, () => {
      assert.equal(validateScore(fixtureText(`studio-profile/${name}.json`)).ok, false);
    });
  }

  it("rechaza un id repetido, un missing vacío, puntos negativos y lo que no es JSON", () => {
    const data = JSON.parse(fixtureText("studio-profile/score-valid.json")) as {
      criteria: { id: string; points: number; missing: string }[];
    };
    const variant = (change: (c: (typeof data.criteria)[number], i: number) => object) =>
      JSON.stringify({ criteria: data.criteria.map((c, i) => ({ ...c, ...change(c, i) })) });
    assert.equal(validateScore(variant((_c, i) => (i === 1 ? { id: "headline" } : {}))).ok, false);
    assert.equal(validateScore(variant((_c, i) => (i === 2 ? { missing: " " } : {}))).ok, false);
    assert.equal(validateScore(variant((_c, i) => (i === 3 ? { points: -1 } : {}))).ok, false);
    assert.equal(validateScore("no es json").ok, false);
    assert.equal(validateScore("[]").ok, false);
  });
});

describe("buildReview", () => {
  it("junta IA y reglas en el orden de la rúbrica y el total es la suma (FR-008, SC-002)", () => {
    const review = buildReview(profile, valid());
    assert.equal(review.criteria.length, 12);
    assert.deepEqual(review.criteria.map((c) => c.id).slice(-3), ["photo", "banner", "custom_url"]);
    // IA: 5+3+4+6+5+4+6+5+3 = 41; foto 4 (dos casillas), banner 3, URL con sufijo 0.
    assert.equal(review.total, 48);
    assert.equal(
      review.total,
      review.criteria.reduce((s, c) => s + c.points, 0),
    );
    const photo = review.criteria.find((c) => c.id === "photo");
    assert.equal(photo?.points, 4);
    assert.match(photo?.missing ?? "", /últimos dos años/);
  });

  it("fuerza a 0 un criterio de IA cuya sección está vacía y lo dice", () => {
    const partial = fixtureJson<ProfileInput>("studio-profile/profile-partial.json");
    const review = buildReview(partial, valid());
    for (const id of ["featured", "recommendations"]) {
      const c = review.criteria.find((x) => x.id === id);
      assert.equal(c?.points, 0, id);
      assert.equal(c?.missing, EMPTY_SECTION_NOTE);
    }
  });

  it("sin secciones de texto califica solo por reglas", () => {
    const rulesOnly: ProfileInput = {
      ...emptyProfile(),
      url: "https://www.linkedin.com/in/cesar-martinez-baeza",
      photo: { face: true, recent: true, background: true },
    };
    assert.equal(hasTextSections(rulesOnly), false);
    assert.equal(hasTextSections(profile), true);
    const review = buildReview(rulesOnly, null);
    assert.equal(review.total, 10);
    assert.ok(review.total >= 0 && review.total <= 100);
  });

  it("con texto pero sin calificaciones de la IA no arma la reseña", () => {
    assert.throws(() => buildReview(profile, null));
  });
});

describe("isStale", () => {
  it("es verdadero cuando la huella del perfil cambió", () => {
    const hash = profileHash(profile);
    assert.equal(isStale(hash, profile), false);
    assert.equal(isStale(hash, { ...profile, skills: "Go" }), true);
  });
});

describe("proposableSections", () => {
  it("solo secciones con puntos perdidos que admiten propuesta, con su texto, lo que falta y su límite", () => {
    const { criteria } = buildReview(profile, valid());
    const targets = proposableSections(profile, criteria);
    assert.deepEqual(
      targets.map((t) => t.section),
      [
        "headline",
        "about",
        "current_role",
        "experience_1",
        "experience_2",
        "experience_3",
        "featured",
        "skills",
      ],
    );
    const about = targets.find((t) => t.section === "about");
    assert.equal(about?.current, profile.about);
    assert.equal(about?.limit, 2600);
    assert.match(about?.missing ?? "", /about_open/);
    assert.match(about?.missing ?? "", /about_body/);
    assert.equal(targets.find((t) => t.section === "experience_2")?.current, profile.experiences[1]);
  });

  it("nunca URL, foto, banner, recomendaciones ni target_fit; nada si todo está completo", () => {
    const full = validateScore(fixtureText("studio-profile/score-full.json"));
    if (!full.ok) throw new Error(full.reason);
    assert.deepEqual(proposableSections(profile, buildReview(profile, full.value).criteria), []);
  });

  it("una experiencia vacía no se propone", () => {
    const partial = { ...profile, experiences: [profile.experiences[0] ?? ""] };
    const sections = proposableSections(partial, buildReview(partial, valid()).criteria).map(
      (t) => t.section,
    );
    assert.ok(sections.includes("experience_1"));
    assert.ok(!sections.includes("experience_2"));
  });
});

describe("validateProposals", () => {
  const targets = () => proposableSections(profile, buildReview(profile, valid()).criteria);

  it("cada sección una vez, limpia y con la calificación del humanizador", () => {
    const r = validateProposals(fixtureText("studio-profile/proposals-valid.json"), targets());
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual(
      r.value.map((p) => p.section),
      ["headline", "about", "experience_1", "skills"],
    );
    for (const p of r.value) {
      assert.equal(p.error, undefined);
      assert.ok(p.humanScore !== null && p.humanScore >= 0 && p.humanScore <= 100, p.section);
    }
    assert.equal(r.value[0]?.current, profile.headline);
  });

  it("si se pasa del límite queda con error y sin texto; las demás siguen válidas y sin recortar", () => {
    const r = validateProposals(fixtureText("studio-profile/proposals-over-limit.json"), targets());
    assert.ok(r.ok);
    if (!r.ok) return;
    const headline = r.value.find((p) => p.section === "headline");
    assert.equal(headline?.text, "");
    assert.equal(headline?.error, PROPOSAL_OVER_LIMIT);
    assert.equal(headline?.humanScore, null);
    assert.match(
      r.value.find((p) => p.section === "about")?.text ?? "",
      /Migré el motor de pagos a microservicios\.$/,
    );
  });

  it("quita caracteres invisibles y guiones largos (SC-004)", () => {
    const r = validateProposals(fixtureText("studio-profile/proposals-invisible.json"), targets());
    assert.ok(r.ok);
    if (!r.ok) return;
    for (const p of r.value) assert.doesNotMatch(p.text, /[\u200B\u2060\u2014]/u, p.section);
  });

  it("descarta lo que no se pidió y lo repetido; sin ninguna válida es inválido", () => {
    const only = targets().filter((t) => t.section === "headline");
    const r = validateProposals(fixtureText("studio-profile/proposals-unrequested.json"), only);
    assert.ok(r.ok);
    if (r.ok)
      assert.deepEqual(
        r.value.map((p) => p.section),
        ["headline"],
      );
    const twice = JSON.stringify({
      proposals: [
        { section: "headline", text: "Uno" },
        { section: "headline", text: "Dos" },
      ],
    });
    const t = validateProposals(twice, only);
    assert.ok(t.ok);
    if (t.ok) assert.equal(t.value[0]?.text, "Uno");
    assert.equal(validateProposals(JSON.stringify({ proposals: [] }), only).ok, false);
    assert.equal(
      validateProposals(JSON.stringify({ proposals: [{ section: "featured", text: "x" }] }), only).ok,
      false,
    );
    assert.equal(validateProposals("no es json", only).ok, false);
  });
});

// 006, data-model.md y research R1/R2: la rúbrica propia de 12 criterios, las reglas sin IA, el orden "arreglar
// primero", la huella del perfil y los límites de LinkedIn por sección.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyProfile, type ProfileInput } from "../../../../src/domain/studio/profile-input.js";
import {
  fixFirst,
  PROFILE_RUBRIC,
  profileHash,
  SECTION_LIMITS,
  scoreBanner,
  scoreCustomUrl,
  scorePhoto,
} from "../../../../src/domain/studio/profile-rubric.js";
import { fixtureJson } from "../../../helpers/fixture.js";

describe("rúbrica del perfil", () => {
  it("tiene 12 criterios en orden, con sus máximos, y suman 100", () => {
    assert.deepEqual(
      PROFILE_RUBRIC.map((c) => [c.id, c.max]),
      [
        ["headline", 14],
        ["about_open", 10],
        ["about_body", 10],
        ["current_role", 10],
        ["experience", 10],
        ["featured", 8],
        ["skills", 8],
        ["target_fit", 8],
        ["recommendations", 6],
        ["photo", 6],
        ["banner", 6],
        ["custom_url", 4],
      ],
    );
    assert.equal(
      PROFILE_RUBRIC.reduce((sum, c) => sum + c.max, 0),
      100,
    );
  });

  it("cada criterio tiene nombre, calificación completa y por qué, y su forma de calificarse", () => {
    for (const c of PROFILE_RUBRIC) {
      assert.ok(c.name.trim() !== "", c.id);
      assert.ok(c.fullMarks.trim() !== "", c.id);
      assert.ok(c.why.trim() !== "", c.id);
    }
    const count = (m: string) => PROFILE_RUBRIC.filter((c) => c.method === m).length;
    assert.equal(count("ai"), 9);
    assert.equal(count("checkbox"), 2);
    assert.equal(count("rule"), 1);
  });
});

describe("reglas sin IA", () => {
  it("foto: 2 puntos por casilla", () => {
    assert.equal(scorePhoto({ face: false, recent: false, background: false }), 0);
    assert.equal(scorePhoto({ face: true, recent: false, background: false }), 2);
    assert.equal(scorePhoto({ face: true, recent: true, background: true }), 6);
  });

  it("banner: 3 puntos por casilla", () => {
    assert.equal(scoreBanner({ message: false, custom: false }), 0);
    assert.equal(scoreBanner({ message: true, custom: false }), 3);
    assert.equal(scoreBanner({ message: true, custom: true }), 6);
  });

  it("URL personalizada: 4 si el id es propio, 0 si trae el sufijo que asigna LinkedIn", () => {
    for (const url of [
      "https://www.linkedin.com/in/cesar-martinez-baeza",
      "https://linkedin.com/in/cesar-martinez-baeza/",
      "linkedin.com/in/cesar-martinez-baeza",
      "http://mx.linkedin.com/in/cesar-martinez-baeza",
      "https://www.linkedin.com/in/facade-dev",
    ]) {
      assert.equal(scoreCustomUrl(url), 4, url);
    }
    for (const url of [
      "https://www.linkedin.com/in/juan-perez-a1b2c3d4",
      "https://www.linkedin.com/in/juan-123456",
      "https://www.linkedin.com/in/1234567",
      "",
      "https://ejemplo.com/in/cesar",
      "https://www.linkedin.com/company/acme",
    ]) {
      assert.equal(scoreCustomUrl(url), 0, url);
    }
  });
});

describe("arreglar primero", () => {
  it("ordena por puntos perdidos y, en un empate, por el orden de la rúbrica", () => {
    const points: Record<string, number> = {
      headline: 10, // pierde 4
      about_open: 6, // pierde 4
      about_body: 10,
      current_role: 2, // pierde 8
      experience: 10,
      featured: 8,
      skills: 8,
      target_fit: 8,
      recommendations: 0, // pierde 6
      photo: 6,
      banner: 6,
      custom_url: 0, // pierde 4
    };
    const ordered = fixFirst(PROFILE_RUBRIC.map((c) => ({ id: c.id, points: points[c.id] ?? 0 })));
    assert.deepEqual(
      ordered.slice(0, 5).map((c) => c.id),
      ["current_role", "recommendations", "headline", "about_open", "custom_url"],
    );
    assert.equal(ordered.length, 12);
  });
});

describe("huella del perfil", () => {
  const base = fixtureJson<ProfileInput>("studio-profile/profile-es.json");

  it("es igual para el mismo perfil y cambia con una letra o una casilla", () => {
    assert.equal(profileHash(base), profileHash({ ...base }));
    assert.notEqual(profileHash(base), profileHash({ ...base, headline: `${base.headline}.` }));
    assert.notEqual(profileHash(base), profileHash({ ...base, photo: { ...base.photo, recent: true } }));
    assert.notEqual(profileHash(base), profileHash(emptyProfile()));
  });

  it("no cambia por espacios en los extremos", () => {
    assert.equal(profileHash(base), profileHash({ ...base, headline: `  ${base.headline}\n` }));
    assert.match(profileHash(base), /^[0-9a-f]{64}$/);
  });
});

describe("límites de LinkedIn", () => {
  it("son los de research R5", () => {
    assert.deepEqual(SECTION_LIMITS, {
      headline: 220,
      about: 2600,
      current_role: 2000,
      experience: 2000,
      featured: 500,
      skills: 1000,
    });
  });
});

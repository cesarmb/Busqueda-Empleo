// 006, data-model.md: lo que la persona pega se limpia y se valida antes de guardarse; nada se guarda si algo excede.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateProfileInput } from "../../../../src/domain/studio/profile-input.js";

const ok = (raw: Parameters<typeof validateProfileInput>[0]) => {
  const r = validateProfileInput(raw);
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

describe("validateProfileInput", () => {
  it("recorta espacios y quita caracteres de control salvo los saltos de línea", () => {
    const v = ok({ headline: "  Java\u0007 backend \u0000 ", about: "Uno\r\nDos\n\tTres\u001b" });
    assert.equal(v.headline, "Java backend");
    assert.equal(v.about, "Uno\nDos\n\tTres");
  });

  it("las casillas ausentes valen false y lo vacío queda vacío", () => {
    const v = ok({});
    assert.deepEqual(v.photo, { face: false, recent: false, background: false });
    assert.deepEqual(v.banner, { message: false, custom: false });
    assert.equal(v.target, "");
    assert.deepEqual(v.experiences, []);
  });

  it("conserva el HTML como texto plano", () => {
    assert.equal(ok({ about: "<b>Hola</b> & <script>x</script>" }).about, "<b>Hola</b> & <script>x</script>");
  });

  it("junta las experiencias con texto en orden y rechaza una cuarta", () => {
    assert.deepEqual(ok({ experiences: ["Uno", " ", "Tres"] }).experiences, ["Uno", "Tres"]);
    const r = validateProfileInput({ experiences: ["1", "2", "3", "4"] });
    assert.equal(r.ok, false);
  });

  const limits: [string, Parameters<typeof validateProfileInput>[0], RegExp][] = [
    ["target", { target: "a".repeat(201) }, /puesto o tema.*200/i],
    ["headline", { headline: "a".repeat(301) }, /titular.*300/i],
    ["about", { about: "a".repeat(3001) }, /acerca de no puede pasar de 3,000 caracteres/i],
    ["currentRole", { currentRole: "a".repeat(2501) }, /puesto actual.*2,500/i],
    ["experiences", { experiences: ["a".repeat(2501)] }, /experiencia 1.*2,500/i],
    ["featured", { featured: "a".repeat(1001) }, /destacados.*1,000/i],
    ["skills", { skills: "a".repeat(1501) }, /aptitudes.*1,500/i],
    ["url", { url: "a".repeat(201) }, /URL.*200/i],
    ["recommendations", { recommendations: "a".repeat(4001) }, /recomendaciones.*4,000/i],
  ];
  for (const [field, raw, message] of limits) {
    it(`rechaza ${field} demasiado largo con su mensaje en español`, () => {
      const r = validateProfileInput(raw);
      assert.equal(r.ok, false);
      if (!r.ok) assert.match(r.message, message);
    });
  }

  it("acepta justo en el límite", () => {
    assert.equal(validateProfileInput({ about: "a".repeat(3000), target: "b".repeat(200) }).ok, true);
  });
});

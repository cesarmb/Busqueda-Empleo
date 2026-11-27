import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_LOCATION, validateFilters } from "../../../src/domain/filters.js";

const base = { topics: "java", windowDays: "30", modalities: ["hybrid", "remote"] };

describe("validación de filtros", () => {
  it("acepta filtros válidos y aplica la ubicación por defecto", () => {
    assert.deepEqual(validateFilters(base), {
      ok: true,
      value: {
        topics: ["java"],
        windowDays: 30,
        modalities: ["hybrid", "remote"],
        location: DEFAULT_LOCATION,
        salaryFloor: null,
      },
    });
    assert.equal(DEFAULT_LOCATION, "Ciudad de México");
  });

  it("separa temas por coma, recorta y quita repetidos", () => {
    const r = validateFilters({ ...base, topics: " java , IA, java " });
    assert.deepEqual(r.ok ? r.value.topics : [], ["java", "IA"]);
  });

  it("exige de 1 a 5 temas", () => {
    assert.equal(validateFilters({ ...base, topics: "" }).ok, false);
    assert.equal(validateFilters({ ...base, topics: "aa,bb,cc,dd,ee" }).ok, true);
    assert.equal(validateFilters({ ...base, topics: "aa,bb,cc,dd,ee,ff" }).ok, false);
  });

  it("cada tema debe tener de 2 a 40 caracteres", () => {
    assert.equal(validateFilters({ ...base, topics: "a" }).ok, false);
    assert.equal(validateFilters({ ...base, topics: "x".repeat(40) }).ok, true);
    assert.equal(validateFilters({ ...base, topics: "x".repeat(41) }).ok, false);
  });

  it("la ventana solo puede ser 1, 7, 15 o 30 días", () => {
    for (const w of ["1", "7", "15", "30"])
      assert.equal(validateFilters({ ...base, windowDays: w }).ok, true);
    for (const w of ["0", "14", "31", "x"])
      assert.equal(validateFilters({ ...base, windowDays: w }).ok, false);
  });

  it("las modalidades son un subconjunto no vacío de onsite, hybrid, remote", () => {
    assert.equal(validateFilters({ ...base, modalities: [] }).ok, false);
    assert.equal(validateFilters({ ...base, modalities: ["onsite", "flex"] }).ok, false);
    const r = validateFilters({ ...base, modalities: ["remote", "remote", "onsite"] });
    assert.deepEqual(r.ok ? r.value.modalities : [], ["onsite", "remote"]);
  });

  it("el piso salarial es un entero ≥ 0 opcional", () => {
    const ok = validateFilters({ ...base, salaryFloor: "50000" });
    assert.equal(ok.ok ? ok.value.salaryFloor : -1, 50000);
    assert.equal(validateFilters({ ...base, salaryFloor: "" }).ok, true);
    assert.equal(validateFilters({ ...base, salaryFloor: "-1" }).ok, false);
    assert.equal(validateFilters({ ...base, salaryFloor: "1.5" }).ok, false);
  });

  it("acepta una ubicación distinta", () => {
    const r = validateFilters({ ...base, location: " Guadalajara " });
    assert.equal(r.ok ? r.value.location : "", "Guadalajara");
  });
});

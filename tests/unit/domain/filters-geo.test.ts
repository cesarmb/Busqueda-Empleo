import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchesGeography, type SearchFilters } from "../../../src/domain/filters.js";

const filters: SearchFilters = {
  topics: ["java"],
  windowDays: 30,
  modalities: ["onsite", "hybrid", "remote"],
  location: "Ciudad de México",
  salaryFloor: null,
};

describe("regla geográfica (FR-010)", () => {
  it("presencial e híbrido solo en la ubicación elegida, con sus alcaldías y alias", () => {
    assert.equal(
      matchesGeography({ modality: "Híbrido", location: "Miguel Hidalgo, Ciudad de México" }, filters),
      true,
    );
    assert.equal(
      matchesGeography({ modality: "Presencial", location: "Tlalpan, Ciudad de México DF" }, filters),
      true,
    );
    assert.equal(matchesGeography({ modality: "Híbrido", location: "CDMX" }, filters), true);
    assert.equal(
      matchesGeography({ modality: "Presencial", location: "Mexico City Metropolitan Area" }, filters),
      true,
    );
    assert.equal(
      matchesGeography({ modality: "Presencial", location: "Monterrey, Nuevo León" }, filters),
      false,
    );
    assert.equal(matchesGeography({ modality: "Híbrido", location: "Guadalajara, Jalisco" }, filters), false);
  });

  it("remoto en cualquier parte de México", () => {
    assert.equal(matchesGeography({ modality: "Remoto", location: "Monterrey, Nuevo León" }, filters), true);
    assert.equal(matchesGeography({ modality: "Remoto", location: "México" }, filters), true);
    assert.equal(matchesGeography({ modality: "Remoto", location: "" }, filters), true);
  });

  it("remoto fuera de México no cuenta", () => {
    assert.equal(
      matchesGeography({ modality: "Remoto", location: "Buenos Aires, Argentina" }, filters),
      false,
    );
  });

  it("respeta las modalidades elegidas", () => {
    const onlyRemote: SearchFilters = { ...filters, modalities: ["remote"] };
    assert.equal(matchesGeography({ modality: "Híbrido", location: "CDMX" }, onlyRemote), false);
    assert.equal(matchesGeography({ modality: "Remoto", location: "Puebla" }, onlyRemote), true);
  });

  it("modalidad desconocida se trata como presencial", () => {
    assert.equal(matchesGeography({ modality: "No especifica", location: "Coyoacán, CDMX" }, filters), true);
    assert.equal(matchesGeography({ modality: "No especifica", location: "Querétaro" }, filters), false);
    const onlyRemote: SearchFilters = { ...filters, modalities: ["remote"] };
    assert.equal(matchesGeography({ modality: "No verificado", location: "CDMX" }, onlyRemote), false);
  });

  it("otra ubicación elegida se compara sin acentos ni mayúsculas", () => {
    const gdl: SearchFilters = { ...filters, location: "Guadalajara" };
    assert.equal(matchesGeography({ modality: "Presencial", location: "GUADALAJARA, Jalisco" }, gdl), true);
    assert.equal(matchesGeography({ modality: "Presencial", location: "CDMX" }, gdl), false);
  });
});

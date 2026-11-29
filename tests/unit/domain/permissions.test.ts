import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ALL_SECTIONS,
  adjustSectionsForRole,
  maxSections,
  validateSections,
} from "../../../src/domain/permissions.js";

describe("permisos por sección", () => {
  it("el rol usuario tiene como máximo home, search, portals, connect y linkedin", () => {
    assert.deepEqual(maxSections("user"), ["home", "search", "portals", "connect", "linkedin"]);
  });

  it("una cuenta nueva recibe la sección LinkedIn con las demás de su rol (002, FR-001a)", () => {
    assert.ok(adjustSectionsForRole("user").includes("linkedin"));
    assert.ok(adjustSectionsForRole("admin").includes("linkedin"));
  });

  it("el rol administrador agrega admin_portals y admin_users", () => {
    assert.deepEqual(maxSections("admin"), [
      "home",
      "search",
      "portals",
      "connect",
      "linkedin",
      "admin_portals",
      "admin_users",
    ]);
  });

  it("acepta un subconjunto dentro del máximo y lo devuelve en el orden del menú", () => {
    assert.deepEqual(validateSections("user", ["search", "home"]), {
      ok: true,
      sections: ["home", "search"],
    });
  });

  it("rechaza asignar a un usuario una sección de administración", () => {
    const result = validateSections("user", ["home", "admin_users"]);
    assert.equal(result.ok, false);
    assert.deepEqual(result.ok ? [] : result.notAllowed, ["admin_users"]);
  });

  it("un administrador siempre conserva admin_users", () => {
    assert.deepEqual(validateSections("admin", ["home"]), { ok: true, sections: ["home", "admin_users"] });
  });

  it("quita duplicados", () => {
    assert.deepEqual(validateSections("user", ["home", "home"]), { ok: true, sections: ["home"] });
  });

  it("al cambiar de rol las secciones pasan al máximo del nuevo rol", () => {
    assert.deepEqual(adjustSectionsForRole("admin"), maxSections("admin"));
    assert.deepEqual(adjustSectionsForRole("user"), maxSections("user"));
  });

  it("ALL_SECTIONS sigue el orden del menú", () => {
    assert.deepEqual(ALL_SECTIONS, maxSections("admin"));
  });
});

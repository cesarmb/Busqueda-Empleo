import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectionBody, warningFor } from "../../../src/client/portal-toggles-model.js";

const LINKEDIN = { id: "linkedin", name: "LinkedIn", requiresConnection: "Apify", connectionActive: false };

describe("modelo de las casillas de portales", () => {
  it("avisa al marcar un portal cuya conexión no está activa", () => {
    assert.equal(
      warningFor(LINKEDIN, true),
      "Conecta Apify en Conectar para que LinkedIn aporte resultados.",
    );
  });

  it("no avisa al desmarcarlo, si la conexión está activa o si no requiere conexión", () => {
    assert.equal(warningFor(LINKEDIN, false), null);
    assert.equal(warningFor({ ...LINKEDIN, connectionActive: true }, true), null);
    assert.equal(
      warningFor({ id: "occ", name: "OCC", requiresConnection: null, connectionActive: false }, true),
      null,
    );
  });

  it("arma el cuerpo de POST /portals/selection con los portales marcados", () => {
    assert.equal(selectionBody(["occ", "linkedin"]), "portalIds=occ&portalIds=linkedin");
    assert.equal(selectionBody([]), "");
  });
});

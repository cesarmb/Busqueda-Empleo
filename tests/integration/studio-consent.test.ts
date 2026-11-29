// 002, FR-015a y FR-015b: consentimiento propio del estudio, independiente del del ranking.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RankingProvider } from "../../src/domain/ranking-provider.js";
import { createConsentsRepo } from "../../src/storage/repositories/consents.js";
import { STUDIO_CONSENT_TEXTS } from "../../src/web/views/studio-consent-texts.js";
import { SequentialIdGenerator } from "../helpers/fakes.js";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";

const gemini: RankingProvider = {
  id: "gemini",
  validateKey: async () => true,
  rank: async () => ({ ok: false, error: "unavailable" }),
};

async function setup() {
  const w = fullApp({ aiProviders: new Map([["gemini", gemini]]) });
  const admin = await w.login(ADMIN_EMAIL);
  await admin.post("/connect/ai/gemini", { key: "AIza-prueba-1234" });
  const adminId = String(w.db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN_EMAIL)?.id);
  const consents = createConsentsRepo(w.db, w.clock, new SequentialIdGenerator("c"));
  return { w, admin, adminId, consents };
}

describe("consentimiento del estudio", () => {
  it("cada proveedor tiene un texto con versión que dice qué se envía, para qué y quién paga", () => {
    for (const [provider, { version, text }] of Object.entries(STUDIO_CONSENT_TEXTS)) {
      assert.match(version, /^\d{4}-\d{2}-\d{2}\.\d+$/, provider);
      assert.match(text, /voz/i, provider);
      assert.match(text, /historias/i, provider);
      assert.match(text, /borrador/i, provider);
      assert.match(text, /tu propia llave/i, provider);
    }
  });

  it("la pantalla muestra el texto del proveedor preferido con su versión mientras no se acepta", async () => {
    const { admin } = await setup();
    const body = String((await admin.get("/linkedin?phase=create")).body);
    assert.ok(body.includes(STUDIO_CONSENT_TEXTS.gemini.version));
    assert.match(body, /action="\/linkedin\/consent"/);
  });

  it("aceptarlo y retirarlo no toca el consentimiento del ranking", async () => {
    const { admin, adminId, consents } = await setup();
    await admin.post("/cv/consent", { provider: "gemini" });

    const granted = await admin.post("/linkedin/consent");
    assert.equal(granted.status, 303);
    assert.equal(
      consents.active(adminId, "gemini", "studio")?.textVersion,
      STUDIO_CONSENT_TEXTS.gemini.version,
    );
    assert.ok(consents.active(adminId, "gemini"), "el del ranking sigue vigente");

    const revoked = await admin.post("/linkedin/consent/revoke");
    assert.equal(revoked.status, 303);
    assert.equal(consents.active(adminId, "gemini", "studio"), undefined);
    assert.ok(consents.active(adminId, "gemini"), "el del ranking sigue vigente");
  });

  it("sin un proveedor de IA conectado no hay nada que aceptar", async () => {
    const w = fullApp();
    const admin = await w.login(ADMIN_EMAIL);
    assert.equal((await admin.post("/linkedin/consent")).status, 409);
  });
});

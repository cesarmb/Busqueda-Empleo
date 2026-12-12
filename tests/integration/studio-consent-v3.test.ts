// 006, research R6: el consentimiento del estudio nombra el perfil pegado y el puesto que se busca. La versión nueva
// invalida las aceptaciones anteriores: la IA no califica el perfil hasta aceptarla otra vez.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createConsentsRepo } from "../../src/storage/repositories/consents.js";
import { STUDIO_CONSENT_TEXTS } from "../../src/web/views/studio-consent-texts.js";
import { SequentialIdGenerator } from "../helpers/fakes.js";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";
import { fakeStudioWriter } from "../helpers/studio-writer.js";

const PREVIOUS = "2026-11-30.2";

describe("consentimiento del estudio, versión 2026-12-11.1", () => {
  it("los 4 proveedores tienen la versión nueva y el texto nombra el perfil y el puesto", () => {
    for (const [provider, text] of Object.entries(STUDIO_CONSENT_TEXTS)) {
      assert.equal(text.version, "2026-12-11.1", provider);
      assert.match(
        text.text,
        /las secciones de tu perfil de LinkedIn que pegues y el puesto que buscas/,
        provider,
      );
    }
  });

  it("una aceptación de la versión anterior ya no vale para calificar el perfil", async () => {
    let calls = 0;
    const writer = fakeStudioWriter({
      scoreProfile: async () => {
        calls += 1;
        return { ok: false, error: "unavailable" };
      },
    });
    const w = fullApp({ aiProviders: new Map([["gemini", writer]]) });
    const admin = await w.login(ADMIN_EMAIL);
    await admin.post("/connect/ai/gemini", { key: "AIza-prueba-1234" });
    const adminId = String(w.db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN_EMAIL)?.id);
    createConsentsRepo(w.db, w.clock, new SequentialIdGenerator("c")).grant(
      adminId,
      "gemini",
      PREVIOUS,
      "studio",
    );
    const form = { confirm: "yes", target: "Java Senior", headline: "Desarrollador Java" };
    const res = await admin.post("/linkedin/profile/score", form);
    assert.equal(res.status, 409);
    assert.match(String(res.body), /Aceptar y usar/);
    assert.equal(calls, 0);
    await admin.post("/linkedin/consent", {});
    await admin.post("/linkedin/profile/score", form);
    assert.equal(calls, 1);
  });
});

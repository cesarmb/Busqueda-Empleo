// 003, FR-026a: el consentimiento del estudio tiene una versión nueva que nombra comentarios, respuestas y clasificar
// personas. Una aceptación de la versión anterior ya no vale: la IA del estudio no se llama hasta aceptar la nueva.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RankingProvider } from "../../src/domain/ranking-provider.js";
import type { DraftRequest, StudioWriter } from "../../src/domain/studio/writer-port.js";
import { createConsentsRepo } from "../../src/storage/repositories/consents.js";
import { STUDIO_CONSENT_TEXTS } from "../../src/web/views/studio-consent-texts.js";
import { SequentialIdGenerator } from "../helpers/fakes.js";
import { ADMIN_EMAIL, fullApp } from "../helpers/full-app.js";

const PREVIOUS_VERSION = "2026-11-29.1";

async function setup() {
  const requests: DraftRequest[] = [];
  const gemini: RankingProvider & StudioWriter = {
    id: "gemini",
    validateKey: async () => true,
    rank: async () => ({ ok: false, error: "unavailable" }),
    draftPost: async (_key, request) => {
      requests.push(request);
      return { ok: true, value: { hooks: ["Uno", "Dos", "Tres"], body: "Cuerpo." } };
    },
    nextQuestion: async () => ({ ok: false, error: "unavailable" }),
    draftComments: async () => ({ ok: false, error: "unavailable" }),
    draftReply: async () => ({ ok: false, error: "unavailable" }),
    scoreProfile: async () => ({ ok: false, error: "unavailable" }),
    proposeProfile: async () => ({ ok: false, error: "unavailable" }),
    classifyPeople: async () => ({ ok: false, error: "unavailable" }),
  };
  const w = fullApp({ aiProviders: new Map([["gemini", gemini]]) });
  const admin = await w.login(ADMIN_EMAIL);
  await admin.post("/connect/ai/gemini", { key: "AIza-prueba-1234" });
  const adminId = String(w.db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN_EMAIL)?.id);
  const consents = createConsentsRepo(w.db, w.clock, new SequentialIdGenerator("c"));
  const created = await admin.post("/linkedin/drafts", { idea: "Mi idea", formula: "F4", language: "es" });
  const draftId = new URL(String(created.headers.location), "http://x").searchParams.get("draft") ?? "";
  return { w, admin, adminId, consents, requests, draftId };
}

describe("consentimiento del estudio, versión nueva", () => {
  it("la versión vigente cambió y su texto nombra los usos nuevos", () => {
    for (const text of Object.values(STUDIO_CONSENT_TEXTS)) {
      assert.notEqual(text.version, PREVIOUS_VERSION);
      assert.match(text.text, /comentarios/);
      assert.match(text.text, /respuestas/);
      assert.match(text.text, /clasificar/);
    }
  });

  it("con la versión anterior aceptada, la IA del estudio no se llama y se pide aceptar la nueva", async () => {
    const { admin, adminId, consents, requests, draftId } = await setup();
    consents.grant(adminId, "gemini", PREVIOUS_VERSION, "studio");
    const res = await admin.post(`/linkedin/drafts/${draftId}/generate`, {});
    assert.equal(res.status, 409);
    assert.match(String(res.body), /Aceptar y usar/);
    assert.equal(requests.length, 0);

    await admin.post("/linkedin/consent", {});
    assert.equal((await admin.post(`/linkedin/drafts/${draftId}/generate`, {})).status, 303);
    assert.equal(requests.length, 1);
    assert.equal(
      consents.active(adminId, "gemini", "studio")?.textVersion,
      STUDIO_CONSENT_TEXTS.gemini.version,
    );
  });

  it("retirar el del estudio no toca el del ranking", async () => {
    const { admin, adminId, consents } = await setup();
    consents.grant(adminId, "gemini", "ranking-v1");
    await admin.post("/linkedin/consent", {});
    await admin.post("/linkedin/consent/revoke", {});
    assert.equal(consents.active(adminId, "gemini", "studio"), undefined);
    assert.equal(consents.active(adminId, "gemini")?.textVersion, "ranking-v1");
  });
});

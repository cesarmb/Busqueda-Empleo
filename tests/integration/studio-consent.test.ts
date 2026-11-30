// 002, FR-015a y FR-015b: consentimiento propio del estudio, independiente del del ranking.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createOpenRouterProvider } from "../../src/adapters/ai/openrouter.js";
import type { RankingProvider } from "../../src/domain/ranking-provider.js";
import { createConsentsRepo } from "../../src/storage/repositories/consents.js";
import { STUDIO_CONSENT_TEXTS } from "../../src/web/views/studio-consent-texts.js";
import { FakeClock, FakeHttpClient, response, SequentialIdGenerator } from "../helpers/fakes.js";
import { fixtureText } from "../helpers/fixture.js";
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

  it("004: OpenRouter tiene su consentimiento del estudio y, sin él, la entrevista no llama a OpenRouter (FR-011)", async () => {
    const { version, text } = STUDIO_CONSENT_TEXTS.openrouter;
    assert.equal(version, "2026-11-30.1");
    assert.match(text, /reenvía al proveedor del modelo que elegiste/);
    assert.match(text, /no guardan tus datos/);

    const or = "https://openrouter.ai/api/v1";
    const http = new FakeHttpClient()
      .on(`${or}/key`, response(200, fixtureText("openrouter/key.json")))
      .on(`${or}/models/acme/lector-1/endpoints`, response(200, fixtureText("openrouter/endpoints-ok.json")))
      .on(`${or}/endpoints/zdr`, response(200, fixtureText("openrouter/zdr.json")))
      .on(
        `${or}/chat/completions`,
        response(
          200,
          JSON.stringify({
            choices: [
              {
                finish_reason: "stop",
                message: {
                  content: JSON.stringify({
                    topic: "turning_point",
                    question: "¿Qué momento cambió tu forma de trabajar?",
                  }),
                },
              },
            ],
          }),
        ),
      );
    const openRouter = createOpenRouterProvider({ http, clock: new FakeClock(), siteUrl: "https://x" });
    const w = fullApp({ http, aiProviders: new Map([["openrouter", openRouter]]) });
    const admin = await w.login(ADMIN_EMAIL);
    await admin.post("/connect/ai/openrouter", { key: "sk-or-v1-prueba", model: "acme/lector-1" });
    const body = String((await admin.get("/linkedin?phase=create")).body);
    assert.ok(body.includes(version), "pide el consentimiento de OpenRouter");

    const res = await admin.post("/linkedin/interview", { confirm: "yes" });
    assert.equal(res.status, 409);
    assert.ok(http.requests.every((r) => !r.url.endsWith("/chat/completions")));

    // Con el consentimiento aceptado, la misma petición sí llega a OpenRouter.
    await admin.post("/linkedin/consent");
    const ok = await admin.post("/linkedin/interview", { confirm: "yes" });
    assert.equal(ok.status, 200, "la pantalla muestra la pregunta");
    assert.match(String(ok.body), /momento/);
    assert.equal(http.requests.filter((r) => r.url.endsWith("/chat/completions")).length, 1);
  });
});

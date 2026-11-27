import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadConfig } from "../../src/config.js";

const KEY = Buffer.alloc(32, 7).toString("base64");

function validEnv(): Record<string, string> {
  return {
    PUBLIC_BASE_URL: "https://empleos.example.com",
    GOOGLE_CLIENT_ID: "client-id",
    GOOGLE_CLIENT_SECRET: "client-secret",
    DATA_ENCRYPTION_KEY: KEY,
    SEED_ADMIN_EMAIL: "Admin@Example.COM",
    DATABASE_PATH: "./data/test.sqlite",
    OPENAI_RANKING_MODEL: "modelo-openai",
    GEMINI_RANKING_MODEL: "modelo-gemini",
  };
}

describe("loadConfig", () => {
  it("carga una configuración válida y normaliza el correo del administrador", () => {
    const config = loadConfig(validEnv());
    assert.equal(config.publicBaseUrl.href, "https://empleos.example.com/");
    assert.equal(config.seedAdminEmail, "admin@example.com");
    assert.equal(config.dataEncryptionKey.length, 32);
    assert.equal(config.databasePath, "./data/test.sqlite");
    assert.equal(config.openaiRankingModel, "modelo-openai");
    assert.equal(config.geminiRankingModel, "modelo-gemini");
    assert.equal(config.isProduction, true);
  });

  it("considera desarrollo cuando la URL pública es http://localhost", () => {
    const config = loadConfig({ ...validEnv(), PUBLIC_BASE_URL: "http://localhost:3000" });
    assert.equal(config.isProduction, false);
  });

  for (const name of Object.keys(validEnv())) {
    it(`falla si falta ${name}`, () => {
      const env = validEnv();
      delete env[name];
      assert.throws(() => loadConfig(env), new RegExp(name));
    });

    it(`falla si ${name} está vacío`, () => {
      assert.throws(() => loadConfig({ ...validEnv(), [name]: "  " }), new RegExp(name));
    });
  }

  it("falla si DATA_ENCRYPTION_KEY no son 32 bytes", () => {
    const short = Buffer.alloc(16, 1).toString("base64");
    assert.throws(() => loadConfig({ ...validEnv(), DATA_ENCRYPTION_KEY: short }), /DATA_ENCRYPTION_KEY/);
  });

  it("falla si PUBLIC_BASE_URL no es una URL", () => {
    assert.throws(() => loadConfig({ ...validEnv(), PUBLIC_BASE_URL: "no es url" }), /PUBLIC_BASE_URL/);
  });

  it("falla si SEED_ADMIN_EMAIL no parece un correo", () => {
    assert.throws(() => loadConfig({ ...validEnv(), SEED_ADMIN_EMAIL: "admin" }), /SEED_ADMIN_EMAIL/);
  });
});

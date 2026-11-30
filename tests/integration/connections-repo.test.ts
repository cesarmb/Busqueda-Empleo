import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createCipher } from "../../src/adapters/crypto.js";
import type { Database } from "../../src/storage/db.js";
import { type ConnectionsRepo, createConnectionsRepo } from "../../src/storage/repositories/connections.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

describe("repositorio de conexiones", () => {
  let db: Database;
  let repo: ConnectionsRepo;
  let userId: string;

  beforeEach(() => {
    db = freshDb();
    const clock = new FakeClock();
    const ids = new SequentialIdGenerator();
    userId = createUsersRepo(db, clock, ids).create({ email: "a@b.mx", name: "Ana", role: "user" }).id;
    repo = createConnectionsRepo(db, clock, ids, createCipher(Buffer.alloc(32, 5), new FakeRandom()));
  });

  it("guarda el secreto cifrado, solo muestra los últimos 4 caracteres y es único por herramienta", () => {
    repo.saveSecret(userId, "apify", "apify_api_PRIMERO1111");
    repo.saveSecret(userId, "apify", "apify_api_SEGUNDO2222");
    const rows = db.prepare("SELECT secret, secret_hint FROM connections WHERE user_id = ?").all(userId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.secret_hint, "2222");
    assert.ok(
      !Buffer.from(rows[0]?.secret as Uint8Array)
        .toString("latin1")
        .includes("SEGUNDO"),
    );
    assert.equal(repo.secretFor(userId, "apify"), "apify_api_SEGUNDO2222");
    const [info] = repo.list(userId);
    assert.deepEqual(Object.keys(info ?? {}).sort(), [
      "connectedAt",
      "hint",
      "model",
      "preferred",
      "status",
      "tool",
    ]);
    assert.equal(info?.hint, "2222");
  });

  it("el único proveedor de IA queda preferido automáticamente; el segundo no", () => {
    repo.saveAiKey(userId, "openai", "sk-uno-1111");
    assert.equal(repo.preferredAi(userId)?.provider, "openai");
    repo.saveAiKey(userId, "anthropic", "sk-ant-dos-2222");
    assert.equal(repo.preferredAi(userId)?.provider, "openai");
  });

  it("cambiar el preferido deja como máximo uno en true", () => {
    repo.saveAiKey(userId, "openai", "sk-1111");
    repo.saveAiKey(userId, "gemini", "AIza-2222");
    assert.equal(repo.setPreferred(userId, "gemini"), true);
    const preferred = db
      .prepare("SELECT tool FROM connections WHERE user_id = ? AND preferred_for_ranking = 1")
      .all(userId)
      .map((r) => r.tool);
    assert.deepEqual(preferred, ["ai_gemini"]);
    assert.equal(repo.setPreferred(userId, "anthropic"), false, "no se prefiere uno sin conectar");
  });

  it("al desconectar el preferido, si queda un solo proveedor pasa a ser el preferido", () => {
    repo.saveAiKey(userId, "openai", "sk-1111");
    repo.saveAiKey(userId, "gemini", "AIza-2222");
    repo.remove(userId, "ai_openai");
    assert.equal(repo.status(userId, "ai_openai"), undefined);
    assert.equal(repo.preferredAi(userId)?.provider, "gemini");
  });

  it("una conexión caducada no entrega su secreto hasta reconectarla", () => {
    repo.saveSecret(userId, "google_sheets", "1//refresh-3333");
    repo.markExpired(userId, "google_sheets");
    assert.equal(repo.status(userId, "google_sheets"), "expired");
    assert.equal(repo.secretFor(userId, "google_sheets"), undefined);
    repo.saveSecret(userId, "google_sheets", "1//refresh-4444");
    assert.equal(repo.status(userId, "google_sheets"), "connected");
  });

  it("la base rechaza herramientas fuera del catálogo", () => {
    assert.throws(() =>
      db
        .prepare(
          "INSERT INTO connections (id, user_id, tool, status, secret, connected_at, last_checked_at) VALUES ('x', ?, 'mistral', 'connected', x'00', 'a', 'a')",
        )
        .run(userId),
    );
  });

  describe("004: OpenRouter con su modelo", () => {
    it("guarda la llave cifrada y el modelo, que se ve en la lista y viaja en la credencial", () => {
      repo.saveAiKey(userId, "openrouter", "sk-or-v1-secreta-9999", "acme/lector-1");
      const [info] = repo.list(userId);
      assert.deepEqual([info?.tool, info?.hint, info?.model], ["ai_openrouter", "9999", "acme/lector-1"]);
      assert.deepEqual(repo.preferredAi(userId), {
        provider: "openrouter",
        credential: { apiKey: "sk-or-v1-secreta-9999", model: "acme/lector-1" },
      });
    });

    it("sin modelo no se puede conectar OpenRouter", () => {
      assert.throws(() => repo.saveAiKey(userId, "openrouter", "sk-or-v1-1111"), /modelo/);
      assert.deepEqual(repo.list(userId), []);
    });

    it("los otros proveedores no llevan modelo en la credencial", () => {
      repo.saveAiKey(userId, "gemini", "AIza-2222");
      assert.deepEqual(repo.preferredAi(userId), { provider: "gemini", credential: { apiKey: "AIza-2222" } });
      assert.equal(repo.list(userId)[0]?.model, null);
    });

    it("setModel cambia solo el modelo, sin tocar la llave; sin conexión devuelve false", () => {
      assert.equal(repo.setModel(userId, "acme/otro"), false);
      repo.saveAiKey(userId, "openrouter", "sk-or-v1-secreta-9999", "acme/lector-1");
      assert.equal(repo.setModel(userId, "acme/otro"), true);
      assert.deepEqual(repo.preferredAi(userId)?.credential, {
        apiKey: "sk-or-v1-secreta-9999",
        model: "acme/otro",
      });
      repo.markExpired(userId, "ai_openrouter");
      assert.equal(
        repo.setModel(userId, "acme/tercero"),
        false,
        "una conexión vencida se reconecta con la llave",
      );
    });

    it("desconectar borra la llave y el modelo", () => {
      repo.saveAiKey(userId, "openrouter", "sk-or-v1-secreta-9999", "acme/lector-1");
      repo.remove(userId, "ai_openrouter");
      assert.equal(Number(db.prepare("SELECT COUNT(*) AS n FROM connections").get()?.n), 0);
    });
  });
});

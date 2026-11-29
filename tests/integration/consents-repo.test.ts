// 002, FR-015a y FR-015b: el consentimiento es vigente por usuario, proveedor y propósito.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createConsentsRepo } from "../../src/storage/repositories/consents.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { freshDb } from "../helpers/db.js";
import { FakeClock, SequentialIdGenerator } from "../helpers/fakes.js";

function setup() {
  const db = freshDb();
  const clock = new FakeClock();
  const ids = new SequentialIdGenerator();
  const userId = createUsersRepo(db, clock, ids).create({ email: "ana@b.mx", name: "Ana", role: "user" }).id;
  return { consents: createConsentsRepo(db, clock, ids), userId };
}

describe("consentimientos por propósito", () => {
  it("sin propósito es el del ranking, como hasta ahora", () => {
    const { consents, userId } = setup();
    consents.grant(userId, "gemini", "r1");
    assert.equal(consents.active(userId, "gemini")?.purpose, "ranking");
    assert.equal(consents.active(userId, "gemini", "studio"), undefined);
  });

  it("retirar el del estudio no toca el del ranking, y viceversa", () => {
    const { consents, userId } = setup();
    consents.grant(userId, "gemini", "r1");
    consents.grant(userId, "gemini", "s1", "studio");
    assert.equal(consents.active(userId, "gemini", "studio")?.textVersion, "s1");

    assert.equal(consents.revoke(userId, "gemini", "studio"), true);
    assert.equal(consents.active(userId, "gemini", "studio"), undefined);
    assert.equal(consents.active(userId, "gemini")?.textVersion, "r1", "el del ranking sigue vigente");

    consents.grant(userId, "gemini", "s2", "studio");
    assert.equal(consents.revoke(userId, "gemini"), true);
    assert.equal(consents.active(userId, "gemini"), undefined);
    assert.equal(
      consents.active(userId, "gemini", "studio")?.textVersion,
      "s2",
      "el del estudio sigue vigente",
    );
  });

  it("un consentimiento nuevo del estudio reemplaza solo al vigente del estudio", () => {
    const { consents, userId } = setup();
    consents.grant(userId, "openai", "r1");
    consents.grant(userId, "openai", "s1", "studio");
    consents.grant(userId, "openai", "s2", "studio");
    assert.equal(consents.active(userId, "openai", "studio")?.textVersion, "s2");
    assert.equal(consents.active(userId, "openai")?.textVersion, "r1");
    assert.equal(consents.history(userId).length, 3);
  });
});

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import { createCipher } from "../../../src/adapters/crypto.js";
import { FakeRandom } from "../../helpers/fakes.js";

const key = Buffer.alloc(32, 3);

describe("cifrado AES-256-GCM", () => {
  it("cifra y descifra texto", () => {
    const cipher = createCipher(key, new FakeRandom());
    const sealed = cipher.encrypt("token-secreto-ñ");
    assert.notEqual(Buffer.from(sealed).toString("utf8"), "token-secreto-ñ");
    assert.equal(cipher.decryptText(sealed), "token-secreto-ñ");
  });

  it("cifra y descifra bytes", () => {
    const cipher = createCipher(key, new FakeRandom());
    const data = randomBytes(1024);
    assert.deepEqual(Buffer.from(cipher.decrypt(cipher.encrypt(data))), data);
  });

  it("dos cifrados del mismo texto difieren porque el nonce es aleatorio", () => {
    const cipher = createCipher(key, new FakeRandom());
    assert.notDeepEqual(cipher.encrypt("mismo"), cipher.encrypt("mismo"));
  });

  it("falla si se altera un byte", () => {
    const cipher = createCipher(key, new FakeRandom());
    const sealed = cipher.encrypt("intocable");
    const last = sealed.length - 1;
    sealed[last] = (sealed[last] ?? 0) ^ 0xff;
    assert.throws(() => cipher.decrypt(sealed));
  });

  it("falla con otra llave", () => {
    const sealed = createCipher(key, new FakeRandom()).encrypt("secreto");
    const other = createCipher(Buffer.alloc(32, 9), new FakeRandom());
    assert.throws(() => other.decrypt(sealed));
  });

  it("rechaza llaves que no son de 32 bytes", () => {
    assert.throws(() => createCipher(Buffer.alloc(16), new FakeRandom()), /32 bytes/);
  });
});

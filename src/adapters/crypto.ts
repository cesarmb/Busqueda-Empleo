import { createCipheriv, createDecipheriv } from "node:crypto";
import type { RandomSource } from "../domain/ports.js";

const NONCE_BYTES = 12;
const TAG_BYTES = 16;

export interface Cipher {
  /** Devuelve nonce (12) + etiqueta (16) + texto cifrado. */
  encrypt(plain: string | Uint8Array): Uint8Array;
  decrypt(sealed: Uint8Array): Uint8Array;
  decryptText(sealed: Uint8Array): string;
}

export function createCipher(key: Uint8Array, random: RandomSource): Cipher {
  if (key.length !== 32) {
    throw new Error("La llave de cifrado debe ser de 32 bytes");
  }

  function decrypt(sealed: Uint8Array): Uint8Array {
    const buf = Buffer.from(sealed);
    const nonce = buf.subarray(0, NONCE_BYTES);
    const tag = buf.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES);
    const body = buf.subarray(NONCE_BYTES + TAG_BYTES);
    const decipher = createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]);
  }

  return {
    encrypt(plain) {
      const nonce = random.bytes(NONCE_BYTES);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      const data = typeof plain === "string" ? Buffer.from(plain, "utf8") : plain;
      const body = Buffer.concat([cipher.update(data), cipher.final()]);
      return Buffer.concat([nonce, cipher.getAuthTag(), body]);
    },
    decrypt,
    decryptText(sealed) {
      return Buffer.from(decrypt(sealed)).toString("utf8");
    },
  };
}

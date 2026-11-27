// Respaldo diario cifrado del archivo SQLite y su restauración (research R13, README "Respaldo diario").
//   node dist/src/tools/backup.js backup  <destino.enc>
//   node dist/src/tools/backup.js restore <respaldo.enc> <destino.sqlite>
// La contraseña llega en BACKUP_PASSPHRASE y la base en DATABASE_PATH; ninguna se escribe en pantalla.
import { createCipheriv, createDecipheriv, scryptSync } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { nodeRandom } from "../adapters/system.js";
import type { RandomSource } from "../domain/ports.js";
import { type Database, openDatabase } from "../storage/db.js";

const MAGIC = Buffer.from("JSB1");
const SALT_BYTES = 16;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const MIN_PASSPHRASE = 12;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;

function keyFor(passphrase: string, salt: Uint8Array): Buffer {
  return scryptSync(passphrase, salt, 32, SCRYPT);
}

/** Formato: "JSB1" + sal + nonce + etiqueta GCM + datos cifrados con AES-256-GCM. */
export function encryptBackup(data: Uint8Array, passphrase: string, random: RandomSource): Uint8Array {
  if (passphrase.length < MIN_PASSPHRASE) {
    throw new Error(`La contraseña del respaldo debe tener al menos ${MIN_PASSPHRASE} caracteres.`);
  }
  const salt = random.bytes(SALT_BYTES);
  const nonce = random.bytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", keyFor(passphrase, salt), nonce);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([MAGIC, salt, nonce, cipher.getAuthTag(), body]);
}

export function decryptBackup(blob: Uint8Array, passphrase: string): Uint8Array {
  const buf = Buffer.from(blob);
  const header = MAGIC.length + SALT_BYTES + NONCE_BYTES + TAG_BYTES;
  if (buf.length < header || !buf.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error("El archivo no es un respaldo de este sitio o está dañado.");
  }
  const saltAt = MAGIC.length;
  const nonceAt = saltAt + SALT_BYTES;
  const tagAt = nonceAt + NONCE_BYTES;
  const bodyAt = tagAt + TAG_BYTES;
  const salt = buf.subarray(saltAt, nonceAt);
  const nonce = buf.subarray(nonceAt, tagAt);
  const tag = buf.subarray(tagAt, bodyAt);
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyFor(passphrase, salt), nonce);
    decipher.setAuthTag(tag);
    return new Uint8Array(Buffer.concat([decipher.update(buf.subarray(bodyAt)), decipher.final()]));
  } catch {
    throw new Error("No se pudo descifrar: la contraseña no coincide o el respaldo está dañado.");
  }
}

/** Copia consistente de una base en uso (VACUUM INTO) y la guarda cifrada; la copia en claro se borra. */
export function writeBackup(db: Database, target: string, passphrase: string, random: RandomSource): void {
  const plain = `${target}.tmp-sqlite`;
  rmSync(plain, { force: true });
  try {
    db.prepare("VACUUM INTO ?").run(plain);
    writeFileSync(target, encryptBackup(readFileSync(plain), passphrase, random));
  } finally {
    rmSync(plain, { force: true });
  }
}

/** Descifra un respaldo en `target`; el sitio debe estar detenido y la base anterior, fuera del camino. */
export function restoreBackup(source: string, target: string, passphrase: string): void {
  writeFileSync(target, decryptBackup(readFileSync(source), passphrase));
}

function main(args: readonly string[]): void {
  const passphrase = process.env.BACKUP_PASSPHRASE ?? "";
  const [command, first, second] = args;
  if (command === "backup" && first !== undefined) {
    const db = openDatabase(process.env.DATABASE_PATH ?? "");
    writeBackup(db, first, passphrase, nodeRandom);
    db.close();
  } else if (command === "restore" && first !== undefined && second !== undefined) {
    restoreBackup(first, second, passphrase);
  } else {
    throw new Error("Uso: backup <destino.enc> | restore <respaldo.enc> <destino.sqlite>");
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

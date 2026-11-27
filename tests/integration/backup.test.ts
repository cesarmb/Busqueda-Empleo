import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { migrate, openDatabase } from "../../src/storage/db.js";
import { createUsersRepo } from "../../src/storage/repositories/users.js";
import { decryptBackup, encryptBackup, restoreBackup, writeBackup } from "../../src/tools/backup.js";
import { FakeClock, FakeRandom, SequentialIdGenerator } from "../helpers/fakes.js";

describe("respaldo cifrado de SQLite", () => {
  it("cifra con la contraseña y solo esa contraseña lo descifra", () => {
    const data = new TextEncoder().encode("contenido de la base");
    const blob = encryptBackup(data, "contraseña larga", new FakeRandom());
    assert.ok(!Buffer.from(blob).includes(Buffer.from("contenido")), "no queda texto en claro");
    assert.deepEqual(decryptBackup(blob, "contraseña larga"), data);
    assert.throws(() => decryptBackup(blob, "otra"), /contraseña|dañado/);
    const tampered = Uint8Array.from(blob);
    tampered[tampered.length - 1] = (tampered[tampered.length - 1] ?? 0) ^ 1;
    assert.throws(() => decryptBackup(tampered, "contraseña larga"), /contraseña|dañado/);
  });

  it("exige una contraseña de al menos 12 caracteres", () => {
    assert.throws(() => encryptBackup(new Uint8Array([1]), "corta", new FakeRandom()), /12 caracteres/);
  });

  it("respalda una base en uso y la restaura con los mismos datos", () => {
    const dir = mkdtempSync(join(tmpdir(), "respaldo-"));
    try {
      const source = join(dir, "origen.sqlite");
      const db = openDatabase(source);
      migrate(db);
      createUsersRepo(db, new FakeClock(), new SequentialIdGenerator()).create({
        email: "ana@b.mx",
        name: "Ana",
        role: "user",
      });
      const encrypted = join(dir, "respaldo.enc");
      writeBackup(db, encrypted, "contraseña larga", new FakeRandom());
      db.close();
      assert.ok(!readFileSync(encrypted).includes(Buffer.from("ana@b.mx")));

      const restored = join(dir, "restaurada.sqlite");
      restoreBackup(encrypted, restored, "contraseña larga");
      const copy = openDatabase(restored);
      assert.equal(copy.prepare("SELECT email FROM users").get()?.email, "ana@b.mx");
      copy.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLogger, redact } from "../../src/logging.js";

describe("registro técnico", () => {
  it("escribe una línea JSON con nivel, evento y campos", () => {
    const lines: string[] = [];
    const logger = createLogger(
      (line) => lines.push(line),
      () => new Date("2026-11-26T18:00:00Z"),
    );
    logger.info("search.portal.done", { portal: "occ", durationMs: 1200 });
    assert.equal(lines.length, 1);
    const entry = JSON.parse(lines[0] ?? "{}") as Record<string, unknown>;
    assert.equal(entry.level, "info");
    assert.equal(entry.event, "search.portal.done");
    assert.equal(entry.portal, "occ");
    assert.equal(entry.durationMs, 1200);
    assert.equal(entry.time, "2026-11-26T18:00:00.000Z");
  });

  it("borra correos dentro de cualquier texto", () => {
    assert.deepEqual(redact({ message: "falló para ana.p@example.com hoy" }), {
      message: "falló para [correo] hoy",
    });
  });

  it("borra campos sensibles por nombre, también anidados", () => {
    assert.deepEqual(
      redact({
        apiKey: "sk-123",
        token: "abc",
        secret: "s",
        password: "p",
        authorization: "Bearer x",
        cv: "texto del cv",
        nested: { refreshToken: "r", ok: 1 },
      }),
      {
        apiKey: "[oculto]",
        token: "[oculto]",
        secret: "[oculto]",
        password: "[oculto]",
        authorization: "[oculto]",
        cv: "[oculto]",
        nested: { refreshToken: "[oculto]", ok: 1 },
      },
    );
  });

  it("borra llaves con forma de llave de API dentro de textos", () => {
    const out = redact({ message: "llave sk-ant-api03-abcdefghijklmnop rechazada" });
    assert.equal(out.message, "llave [llave] rechazada");
  });

  it("borra tokens de Google (de actualización y de acceso) dentro de textos", () => {
    const out = redact({ message: "Google rechazó 1//0gAbCdEfGhIjKlMnOp y ya29.a0AbCdEfGhIjKlMnOp" });
    assert.equal(out.message, "Google rechazó [token] y [token]");
  });

  it("no altera los datos originales", () => {
    const original = { token: "abc" };
    redact(original);
    assert.equal(original.token, "abc");
  });
});

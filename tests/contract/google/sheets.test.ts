import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSheetsClient } from "../../../src/adapters/google/sheets.js";
import { exportToSheets, sheetTitle } from "../../../src/export/sheets-export.js";
import { FakeHttpClient, fixture, response } from "../../helpers/fakes.js";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const CREATE_URL = "https://sheets.googleapis.com/v4/spreadsheets";
const APPEND_URL =
  "https://sheets.googleapis.com/v4/spreadsheets/1AbCdEfG/values/Resultados!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS";

function client(http: FakeHttpClient) {
  return createSheetsClient({ http, clientId: "cliente", clientSecret: "secreto" });
}

function okHttp() {
  return new FakeHttpClient()
    .on(TOKEN_URL, response(200, fixture("google/sheets/token-ok.json")))
    .on(CREATE_URL, response(200, fixture("google/sheets/create-ok.json")))
    .on(APPEND_URL, response(200, fixture("google/sheets/append-ok.json")));
}

describe("exportación a Google Sheets", () => {
  it("el título es '{temas} - {AAAA-MM-DD HH:mm}' en hora de México", () => {
    assert.equal(
      sheetTitle(["java", "IA"], new Date("2026-11-27T18:05:00.000Z")),
      "java, IA - 2026-11-27 12:05",
    );
  });

  it("renueva el token, crea la hoja 'Resultados', escribe en bloques de 500 filas y devuelve la URL", async () => {
    const http = okHttp();
    const rows = Array.from({ length: 1_100 }, (_, i) => [`Puesto ${i}`, i]);
    const outcome = await exportToSheets(client(http), {
      refreshToken: "1//refresh",
      title: "java - 2026-11-27 12:05",
      headers: ["Puesto", "Puntaje (0-100)"],
      rows,
    });
    assert.deepEqual(outcome, { ok: true, url: "https://docs.google.com/spreadsheets/d/1AbCdEfG/edit" });

    const [token, create, ...appends] = http.requests;
    assert.equal(token?.method, "POST");
    const tokenBody = new URLSearchParams(token?.body ?? "");
    assert.deepEqual(
      [tokenBody.get("grant_type"), tokenBody.get("refresh_token"), tokenBody.get("client_id")],
      ["refresh_token", "1//refresh", "cliente"],
    );
    assert.equal(create?.headers?.authorization, "Bearer ya29.token-de-prueba");
    assert.deepEqual(JSON.parse(create?.body ?? "{}"), {
      properties: { title: "java - 2026-11-27 12:05" },
      sheets: [{ properties: { title: "Resultados" } }],
    });
    const blocks = appends.map((r) => JSON.parse(r.body ?? "{}").values as unknown[][]);
    assert.deepEqual(
      blocks.map((b) => b.length),
      [500, 500, 101],
    );
    assert.deepEqual(blocks[0]?.[0], ["Puesto", "Puntaje (0-100)"], "la primera fila son los encabezados");
    assert.deepEqual(blocks[0]?.[1], ["Puesto 0", 0], "los números van como números");
  });

  it("invalid_grant al renovar el token o 401 de Sheets dejan la conexión 'expired'", async () => {
    const revoked = new FakeHttpClient().on(
      TOKEN_URL,
      response(400, fixture("google/sheets/token-invalid-grant.json")),
    );
    assert.deepEqual(
      await exportToSheets(client(revoked), { refreshToken: "x", title: "t", headers: ["a"], rows: [] }),
      { ok: false, error: "expired" },
    );
    const unauthorized = new FakeHttpClient()
      .on(TOKEN_URL, response(200, fixture("google/sheets/token-ok.json")))
      .on(CREATE_URL, response(401, fixture("google/sheets/error-401.json")));
    assert.deepEqual(
      await exportToSheets(client(unauthorized), { refreshToken: "x", title: "t", headers: ["a"], rows: [] }),
      { ok: false, error: "expired" },
    );
  });

  it("otros errores o la red caída son 'unavailable'", async () => {
    const down = new FakeHttpClient()
      .on(TOKEN_URL, response(200, fixture("google/sheets/token-ok.json")))
      .on(CREATE_URL, response(503, "{}"));
    assert.deepEqual(
      await exportToSheets(client(down), { refreshToken: "x", title: "t", headers: ["a"], rows: [] }),
      { ok: false, error: "unavailable" },
    );
    const offline = new FakeHttpClient().on(TOKEN_URL, () => {
      throw new Error("sin red");
    });
    assert.deepEqual(
      await exportToSheets(client(offline), { refreshToken: "x", title: "t", headers: ["a"], rows: [] }),
      { ok: false, error: "unavailable" },
    );
  });
});

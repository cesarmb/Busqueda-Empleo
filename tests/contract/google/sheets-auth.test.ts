import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSheetsAuth, SHEETS_SCOPE } from "../../../src/adapters/google/sheets-auth.js";
import { FakeHttpClient, response } from "../../helpers/fakes.js";

function auth(http: FakeHttpClient) {
  return createSheetsAuth({
    http,
    clientId: "cliente",
    clientSecret: "secreto",
    redirectUri: "https://empleo.ejemplo.mx/connect/google/callback",
  });
}

describe("OAuth de Google Sheets", () => {
  it("pide solo drive.file, acceso sin conexión y consentimiento, con PKCE", () => {
    const url = auth(new FakeHttpClient()).authorizationUrl("estado", "reto");
    assert.equal(url.searchParams.get("scope"), SHEETS_SCOPE);
    assert.equal(SHEETS_SCOPE, "https://www.googleapis.com/auth/drive.file");
    assert.equal(url.searchParams.get("access_type"), "offline");
    assert.equal(url.searchParams.get("prompt"), "consent");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.equal(url.searchParams.get("redirect_uri"), "https://empleo.ejemplo.mx/connect/google/callback");
  });

  it("canjea el código por el token de actualización; sin él devuelve null", async () => {
    const ok = new FakeHttpClient().on(
      "https://oauth2.googleapis.com/token",
      response(200, JSON.stringify({ access_token: "ya29.x", refresh_token: "1//r", scope: SHEETS_SCOPE })),
    );
    assert.equal(await auth(ok).exchange("codigo", "verificador"), "1//r");
    const none = new FakeHttpClient().on(
      "https://oauth2.googleapis.com/token",
      response(200, JSON.stringify({ access_token: "ya29.x" })),
    );
    assert.equal(await auth(none).exchange("codigo", "verificador"), null);
  });

  it("revoca el token en Google y no falla si no hay red", async () => {
    const http = new FakeHttpClient().on("https://oauth2.googleapis.com/revoke", response(200, "{}"));
    await auth(http).revoke("1//r");
    assert.equal(new URLSearchParams(http.requests[0]?.body ?? "").get("token"), "1//r");
    const offline = new FakeHttpClient().on("https://oauth2.googleapis.com/revoke", () => {
      throw new Error("sin red");
    });
    await auth(offline).revoke("1//r");
  });
});

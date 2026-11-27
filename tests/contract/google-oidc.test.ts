import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { before, describe, it } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, type JWK, SignJWT } from "jose";
import {
  buildAuthorizationUrl,
  createPkce,
  exchangeCodeForIdToken,
  verifyGoogleIdToken,
} from "../../src/adapters/google/oidc.js";
import { FakeHttpClient, FakeRandom, response } from "../helpers/fakes.js";

// Las llaves se generan al vuelo: no se guardan llaves privadas en el repositorio.
const CLIENT_ID = "client-123.apps.googleusercontent.com";
const NOW = new Date("2026-11-27T12:00:00Z");
let privateKey: CryptoKey;
let otherKey: CryptoKey;
let jwks: ReturnType<typeof createLocalJWKSet>;

before(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair("RS256")).privateKey;
  const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256" };
  jwks = createLocalJWKSet({ keys: [jwk] });
});

async function token(
  claims: Record<string, unknown>,
  opts: { key?: CryptoKey; iss?: string; aud?: string; expSecondsFromNow?: number } = {},
): Promise<string> {
  const iat = Math.floor(NOW.getTime() / 1000);
  return new SignJWT({ email: "Ana@Example.com", email_verified: true, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(opts.iss ?? "https://accounts.google.com")
    .setAudience(opts.aud ?? CLIENT_ID)
    .setSubject("google-sub-1")
    .setIssuedAt(iat)
    .setExpirationTime(iat + (opts.expSecondsFromNow ?? 3600))
    .sign(opts.key ?? privateKey);
}

const verify = (idToken: string) => verifyGoogleIdToken(idToken, { clientId: CLIENT_ID, jwks, now: NOW });

describe("verificación del ID token de Google", () => {
  it("acepta un token válido y devuelve el correo en minúsculas", async () => {
    assert.deepEqual(await verify(await token({})), { ok: true, email: "ana@example.com" });
  });

  it("acepta el emisor sin https", async () => {
    assert.equal((await verify(await token({}, { iss: "accounts.google.com" }))).ok, true);
  });

  it("rechaza firma inválida", async () => {
    assert.equal((await verify(await token({}, { key: otherKey }))).ok, false);
  });

  it("rechaza emisor incorrecto", async () => {
    assert.equal((await verify(await token({}, { iss: "https://evil.example.com" }))).ok, false);
  });

  it("rechaza audiencia incorrecta", async () => {
    assert.equal((await verify(await token({}, { aud: "otro-cliente" }))).ok, false);
  });

  it("rechaza token vencido", async () => {
    assert.equal((await verify(await token({}, { expSecondsFromNow: -60 }))).ok, false);
  });

  it("rechaza correo no verificado o ausente", async () => {
    assert.equal((await verify(await token({ email_verified: false }))).ok, false);
    assert.equal((await verify(await token({ email: undefined }))).ok, false);
  });
});

describe("URL de autorización y PKCE", () => {
  it("pide solo openid email profile, con PKCE S256 y state", () => {
    const pkce = createPkce(new FakeRandom());
    const url = buildAuthorizationUrl({
      clientId: CLIENT_ID,
      redirectUri: "https://empleos.example.com/auth/google/callback",
      state: "estado-1",
      codeChallenge: pkce.challenge,
    });
    assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(url.searchParams.get("scope"), "openid email profile");
    assert.equal(url.searchParams.get("response_type"), "code");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.equal(url.searchParams.get("code_challenge"), pkce.challenge);
    assert.equal(url.searchParams.get("state"), "estado-1");
    assert.equal(url.searchParams.get("client_id"), CLIENT_ID);
  });

  it("el challenge es el SHA-256 en base64url del verifier", () => {
    const pkce = createPkce(new FakeRandom());
    assert.ok(pkce.verifier.length >= 43);
    assert.equal(pkce.challenge, createHash("sha256").update(pkce.verifier).digest("base64url"));
  });
});

describe("intercambio del código", () => {
  it("envía code, verifier y credenciales y devuelve el id_token", async () => {
    const http = new FakeHttpClient().on(
      "https://oauth2.googleapis.com/token",
      response(200, JSON.stringify({ id_token: "jwt-1", access_token: "a" })),
    );
    const idToken = await exchangeCodeForIdToken(http, {
      code: "code-1",
      verifier: "ver-1",
      clientId: CLIENT_ID,
      clientSecret: "secreto",
      redirectUri: "https://empleos.example.com/auth/google/callback",
    });
    assert.equal(idToken, "jwt-1");
    const body = new URLSearchParams(http.requests[0]?.body ?? "");
    assert.equal(http.requests[0]?.method, "POST");
    assert.equal(body.get("code"), "code-1");
    assert.equal(body.get("code_verifier"), "ver-1");
    assert.equal(body.get("grant_type"), "authorization_code");
  });

  it("devuelve null si Google rechaza el código", async () => {
    const http = new FakeHttpClient().on(
      "https://oauth2.googleapis.com/token",
      response(400, JSON.stringify({ error: "invalid_grant" })),
    );
    const idToken = await exchangeCodeForIdToken(http, {
      code: "malo",
      verifier: "v",
      clientId: CLIENT_ID,
      clientSecret: "s",
      redirectUri: "https://x/cb",
    });
    assert.equal(idToken, null);
  });
});

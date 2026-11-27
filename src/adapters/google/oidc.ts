import { createHash } from "node:crypto";
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";
import type { HttpClient, RandomSource } from "../../domain/ports.js";

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export const googleJwks: JWTVerifyGetKey = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);

export interface Pkce {
  readonly verifier: string;
  readonly challenge: string;
}

export function createPkce(random: RandomSource): Pkce {
  const verifier = Buffer.from(random.bytes(32)).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function buildAuthorizationUrl(opts: {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string;
  readonly codeChallenge: string;
  readonly scope?: string;
  readonly offline?: boolean;
}): URL {
  const url = new URL(AUTH_ENDPOINT);
  url.searchParams.set("client_id", opts.clientId);
  url.searchParams.set("redirect_uri", opts.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", opts.scope ?? "openid email profile");
  url.searchParams.set("state", opts.state);
  url.searchParams.set("code_challenge", opts.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", opts.offline ? "consent" : "select_account");
  if (opts.offline) url.searchParams.set("access_type", "offline");
  return url;
}

export interface TokenResponse {
  readonly idToken: string | null;
  readonly refreshToken: string | null;
  readonly accessToken: string | null;
}

export async function exchangeCode(
  http: HttpClient,
  opts: {
    readonly code: string;
    readonly verifier: string;
    readonly clientId: string;
    readonly clientSecret: string;
    readonly redirectUri: string;
  },
): Promise<TokenResponse | null> {
  const res = await http.request({
    url: TOKEN_ENDPOINT,
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: opts.code,
      code_verifier: opts.verifier,
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      redirect_uri: opts.redirectUri,
    }).toString(),
  });
  if (res.status !== 200) return null;
  let json: unknown;
  try {
    json = JSON.parse(res.body);
  } catch {
    return null;
  }
  const obj = (typeof json === "object" && json !== null ? json : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
  return {
    idToken: str(obj.id_token),
    refreshToken: str(obj.refresh_token),
    accessToken: str(obj.access_token),
  };
}

export async function exchangeCodeForIdToken(
  http: HttpClient,
  opts: Parameters<typeof exchangeCode>[1],
): Promise<string | null> {
  return (await exchangeCode(http, opts))?.idToken ?? null;
}

export type VerifiedIdToken = { readonly ok: true; readonly email: string } | { readonly ok: false };

export async function verifyGoogleIdToken(
  idToken: string,
  opts: { readonly clientId: string; readonly jwks: JWTVerifyGetKey; readonly now: Date },
): Promise<VerifiedIdToken> {
  try {
    const { payload } = await jwtVerify(idToken, opts.jwks, {
      issuer: ISSUERS,
      audience: opts.clientId,
      currentDate: opts.now,
      algorithms: ["RS256"],
    });
    if (payload.email_verified !== true || typeof payload.email !== "string" || payload.email === "") {
      return { ok: false };
    }
    return { ok: true, email: payload.email.trim().toLowerCase() };
  } catch {
    return { ok: false };
  }
}

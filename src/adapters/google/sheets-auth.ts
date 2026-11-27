// OAuth de Google Sheets, separado del inicio de sesión (FR-007a): alcance drive.file (solo archivos que crea
// el sitio) y acceso sin conexión para obtener un token de actualización (research R9).
import type { HttpClient } from "../../domain/ports.js";
import { buildAuthorizationUrl, exchangeCode } from "./oidc.js";

export const SHEETS_SCOPE = "https://www.googleapis.com/auth/drive.file";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

export function createSheetsAuth(deps: {
  readonly http: HttpClient;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
}) {
  return {
    authorizationUrl(state: string, codeChallenge: string): URL {
      return buildAuthorizationUrl({
        clientId: deps.clientId,
        redirectUri: deps.redirectUri,
        state,
        codeChallenge,
        scope: SHEETS_SCOPE,
        offline: true,
      });
    },
    /** Token de actualización, o null si Google no lo entregó. */
    async exchange(code: string, verifier: string): Promise<string | null> {
      try {
        const tokens = await exchangeCode(deps.http, {
          code,
          verifier,
          clientId: deps.clientId,
          clientSecret: deps.clientSecret,
          redirectUri: deps.redirectUri,
        });
        return tokens?.refreshToken ?? null;
      } catch {
        return null;
      }
    },
    /** Revoca el token en Google; si falla se borra igual del sitio. */
    async revoke(token: string): Promise<void> {
      try {
        await deps.http.request({
          url: REVOKE_URL,
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token }).toString(),
        });
      } catch {
        // Sin red: el token se borra del sitio de todos modos.
      }
    },
  };
}

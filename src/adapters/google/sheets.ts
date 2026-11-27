// Cliente mínimo de Google Sheets API v4 con `fetch` (contracts/external-services.md): renueva el token de
// acceso con el token de actualización del usuario (alcance drive.file), crea hojas y agrega filas.
import type { HttpClient, HttpResponse } from "../../domain/ports.js";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

export type SheetsError = "expired" | "unavailable";
export type SheetsResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: SheetsError };

export interface SheetsClient {
  accessToken(refreshToken: string): Promise<SheetsResult<string>>;
  createSpreadsheet(
    token: string,
    title: string,
    sheetName: string,
  ): Promise<SheetsResult<{ id: string; url: string }>>;
  appendRows(
    token: string,
    id: string,
    sheetName: string,
    rows: readonly (readonly (string | number)[])[],
  ): Promise<SheetsResult<null>>;
}

function parse(res: HttpResponse): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(res.body);
    return typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** FR-029: 401 o `invalid_grant` significan que la conexión caducó; lo demás, que no se pudo ahora. */
function failure(res: HttpResponse): SheetsError {
  return res.status === 401 || parse(res).error === "invalid_grant" ? "expired" : "unavailable";
}

async function send(
  http: HttpClient,
  req: Parameters<HttpClient["request"]>[0],
): Promise<HttpResponse | null> {
  try {
    return await http.request(req);
  } catch {
    return null;
  }
}

export function createSheetsClient(deps: {
  readonly http: HttpClient;
  readonly clientId: string;
  readonly clientSecret: string;
}): SheetsClient {
  const json = (token: string) => ({ authorization: `Bearer ${token}`, "content-type": "application/json" });

  return {
    async accessToken(refreshToken) {
      const res = await send(deps.http, {
        url: TOKEN_URL,
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: refreshToken,
          client_id: deps.clientId,
          client_secret: deps.clientSecret,
        }).toString(),
      });
      if (res === null) return { ok: false, error: "unavailable" };
      const token = parse(res).access_token;
      if (res.status !== 200 || typeof token !== "string") return { ok: false, error: failure(res) };
      return { ok: true, value: token };
    },

    async createSpreadsheet(token, title, sheetName) {
      const res = await send(deps.http, {
        url: SHEETS,
        method: "POST",
        headers: json(token),
        body: JSON.stringify({ properties: { title }, sheets: [{ properties: { title: sheetName } }] }),
      });
      if (res === null) return { ok: false, error: "unavailable" };
      const data = parse(res);
      if (
        res.status !== 200 ||
        typeof data.spreadsheetId !== "string" ||
        typeof data.spreadsheetUrl !== "string"
      ) {
        return { ok: false, error: failure(res) };
      }
      return { ok: true, value: { id: data.spreadsheetId, url: data.spreadsheetUrl } };
    },

    async appendRows(token, id, sheetName, rows) {
      const range = encodeURIComponent(`${sheetName}!A1`).replace(/%21/g, "!");
      const res = await send(deps.http, {
        url: `${SHEETS}/${encodeURIComponent(id)}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        method: "POST",
        headers: json(token),
        body: JSON.stringify({ values: rows }),
      });
      if (res === null) return { ok: false, error: "unavailable" };
      return res.status === 200 ? { ok: true, value: null } : { ok: false, error: failure(res) };
    },
  };
}

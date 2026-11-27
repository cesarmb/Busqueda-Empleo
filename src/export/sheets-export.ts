// Exportación a una hoja nueva de Google Sheets (FR-019, FR-020): nunca se modifica una hoja anterior.
import type { SheetsClient, SheetsError } from "../adapters/google/sheets.js";
import type { Cell } from "./columns.js";

const SHEET_NAME = "Resultados";
const BLOCK_ROWS = 500;

/** `{temas} - {AAAA-MM-DD HH:mm}` en hora de México. */
export function sheetTitle(topics: readonly string[], now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${topics.join(", ")} - ${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

export type SheetsExport =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly error: SheetsError };

export async function exportToSheets(
  client: SheetsClient,
  input: {
    readonly refreshToken: string;
    readonly title: string;
    readonly headers: readonly string[];
    readonly rows: readonly (readonly Cell[])[];
  },
): Promise<SheetsExport> {
  const token = await client.accessToken(input.refreshToken);
  if (!token.ok) return token;
  const sheet = await client.createSpreadsheet(token.value, input.title, SHEET_NAME);
  if (!sheet.ok) return sheet;
  const all = [input.headers, ...input.rows];
  for (let i = 0; i < all.length; i += BLOCK_ROWS) {
    const written = await client.appendRows(
      token.value,
      sheet.value.id,
      SHEET_NAME,
      all.slice(i, i + BLOCK_ROWS),
    );
    if (!written.ok) return written;
  }
  return { ok: true, url: sheet.value.url };
}

// Eliminación definitiva a petición de la persona (FR-033a a FR-033c).
import { createHash } from "node:crypto";
import type { RandomSource } from "./ports.js";

/** Nombre que queda en la cuenta tras borrar sus datos. */
export const ERASED_NAME = "Cuenta eliminada";

/** Lo que se borra, para la pantalla de confirmación. */
export const ERASED_DATA: readonly string[] = [
  "su CV y sus consentimientos",
  "su historial de búsquedas, vacantes y exportaciones",
  "su selección de portales",
  "sus conexiones (Google Sheets, Apify y llaves de IA), revocando Google cuando se puede",
];

export interface EraseUserPorts {
  readonly cancelSearches: (userId: string) => void;
  readonly closeSessions: (userId: string) => void;
  readonly sheetsToken: (userId: string) => string | undefined;
  readonly revokeSheets: (token: string) => Promise<void>;
  /** Borra los datos personales y deja la cuenta como eliminada con el correo dado. */
  readonly wipe: (userId: string, erasedEmail: string) => void;
  readonly random: RandomSource;
}

/**
 * Hash irreversible que conserva la unicidad del correo sin guardarlo: lleva una sal aleatoria que se
 * descarta, así que no se puede recuperar ni comprobar contra una lista de correos.
 */
export function erasedEmail(random: RandomSource): string {
  return `erased:${createHash("sha256").update(random.bytes(32)).digest("hex")}`;
}

export async function eraseUser(ports: EraseUserPorts, userId: string): Promise<void> {
  ports.cancelSearches(userId);
  ports.closeSessions(userId);
  const token = ports.sheetsToken(userId);
  if (token !== undefined) {
    // Revocar es lo deseable, pero si Google no responde los datos se borran igual.
    await ports.revokeSheets(token).catch(() => {});
  }
  ports.wipe(userId, erasedEmail(ports.random));
}

// Preferencias de publicación del estudio, una por persona (003, data-model.md): la cuenta de LinkedIn de Publora
// (su nombre visible va cifrado) y la meta semanal de interacciones.
import type { Cipher } from "../../adapters/crypto.js";
import type { Clock } from "../../domain/ports.js";
import type { StudioSettings } from "../../domain/studio/types.js";
import type { Database } from "../db.js";

export const DEFAULT_WEEKLY_GOAL = 15;

export interface StudioSettingsRepo {
  get(userId: string): StudioSettings;
  setAccount(userId: string, platformId: string | null, name: string | null): void;
  setGoal(userId: string, goal: number): void;
}

export function createStudioSettingsRepo(db: Database, clock: Clock, cipher: Cipher): StudioSettingsRepo {
  const one = db.prepare(
    "SELECT publora_platform_id, publora_account_name, weekly_goal FROM studio_settings WHERE user_id = ?",
  );
  const ensure = db.prepare("INSERT OR IGNORE INTO studio_settings (user_id, updated_at) VALUES (?, ?)");
  const account = db.prepare(
    "UPDATE studio_settings SET publora_platform_id = ?, publora_account_name = ?, updated_at = ? WHERE user_id = ?",
  );
  const goal = db.prepare("UPDATE studio_settings SET weekly_goal = ?, updated_at = ? WHERE user_id = ?");
  return {
    get(userId) {
      const r = one.get(userId);
      if (r === undefined)
        return { publoraPlatformId: null, publoraAccountName: null, weeklyGoal: DEFAULT_WEEKLY_GOAL };
      return {
        publoraPlatformId: r.publora_platform_id === null ? null : String(r.publora_platform_id),
        publoraAccountName:
          r.publora_account_name === null ? null : cipher.decryptText(r.publora_account_name as Uint8Array),
        weeklyGoal: Number(r.weekly_goal),
      };
    },
    setAccount(userId, platformId, name) {
      const now = clock.now().toISOString();
      ensure.run(userId, now);
      account.run(platformId, name === null ? null : cipher.encrypt(name), now, userId);
    },
    setGoal(userId, value) {
      const now = clock.now().toISOString();
      ensure.run(userId, now);
      goal.run(value, now, userId);
    },
  };
}

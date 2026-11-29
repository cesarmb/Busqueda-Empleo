// Plan semanal del estudio, cifrado (002, FR-009 a FR-012, FR-027).
import type { Cipher } from "../../adapters/crypto.js";
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { WeekPlan } from "../../domain/studio/types.js";
import type { Database } from "../db.js";

export interface StudioWeeksRepo {
  get(userId: string, weekStart: string): WeekPlan | undefined;
  save(userId: string, weekStart: string, plan: WeekPlan): void;
}

export function createStudioWeeksRepo(
  db: Database,
  clock: Clock,
  ids: IdGenerator,
  cipher: Cipher,
): StudioWeeksRepo {
  const one = db.prepare("SELECT content FROM studio_weeks WHERE user_id = ? AND week_start = ?");
  const upsert = db.prepare(
    "INSERT INTO studio_weeks (id, user_id, week_start, content, updated_at) VALUES (?, ?, ?, ?, ?) " +
      "ON CONFLICT(user_id, week_start) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at",
  );
  return {
    get(userId, weekStart) {
      const r = one.get(userId, weekStart);
      return r === undefined
        ? undefined
        : (JSON.parse(cipher.decryptText(r.content as Uint8Array)) as WeekPlan);
    },
    save(userId, weekStart, plan) {
      upsert.run(
        ids.next(),
        userId,
        weekStart,
        cipher.encrypt(JSON.stringify(plan)),
        clock.now().toISOString(),
      );
    },
  };
}

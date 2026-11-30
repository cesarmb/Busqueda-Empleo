// Revisión periódica de los posts programados (003, research R3, FR-008): pregunta a Publora si ya salieron. Solo lee
// y no cuesta. Sin confirmación nunca se marca Publicado; después de 7 días sin respuesta deja de revisar.
import type { Clock } from "../domain/ports.js";
import type { PublishingService } from "../domain/studio/publishing-port.js";
import type { ConnectionsRepo } from "../storage/repositories/connections.js";
import type { StudioDraftsRepo } from "../storage/repositories/studio-drafts.js";
import type { StudioSchedulesRepo } from "../storage/repositories/studio-schedules.js";

export const CONFIRM_EVERY_MS = 15 * 60_000;
export const GIVE_UP_DAYS = 7;
const DAY_MS = 86_400_000;

export interface ConfirmDeps {
  readonly clock: Clock;
  readonly schedules: StudioSchedulesRepo;
  readonly drafts: StudioDraftsRepo;
  readonly connections: ConnectionsRepo;
  readonly publishing: PublishingService;
}

export interface ConfirmResult {
  readonly checked: number;
  readonly published: number;
  readonly failed: number;
  readonly unconfirmed: number;
}

export async function confirmPublications(deps: ConfirmDeps): Promise<ConfirmResult> {
  const now = deps.clock.now();
  const giveUp = now.getTime() - GIVE_UP_DAYS * DAY_MS;
  let checked = 0;
  let published = 0;
  let failed = 0;
  let unconfirmed = 0;
  for (const s of deps.schedules.due(now.toISOString())) {
    if (Date.parse(s.scheduledAt) < giveUp) continue;
    const key = deps.connections.secretFor(s.userId, "publora");
    if (key === undefined) continue;
    checked += 1;
    const out = await deps.publishing.status(key, s.postGroupId, new AbortController().signal);
    const lastCheckedAt = now.toISOString();
    if (!out.ok) {
      if (out.error === "invalid_key") {
        deps.connections.markExpired(s.userId, "publora");
        continue;
      }
      deps.schedules.update(s.userId, s.id, { status: "unconfirmed", lastCheckedAt });
      unconfirmed += 1;
      continue;
    }
    const status = out.value;
    if (status.state === "published") {
      deps.schedules.update(s.userId, s.id, {
        status: "published",
        postedUrn: status.postUrn,
        permalink: status.permalink,
        publishedAt: status.publishedAt ?? lastCheckedAt,
        lastCheckedAt,
        lastError: null,
      });
      deps.drafts.update(s.userId, s.draftId, { status: "published" });
      published += 1;
    } else if (status.state === "failed") {
      deps.schedules.update(s.userId, s.id, {
        status: "failed",
        lastCheckedAt,
        lastError: status.reason ?? "Publora no pudo publicarlo.",
      });
      failed += 1;
    } else {
      // Ya pasó su hora y Publora todavía no lo confirma: se vuelve a revisar.
      deps.schedules.update(s.userId, s.id, { status: "unconfirmed", lastCheckedAt });
      unconfirmed += 1;
    }
  }
  return { checked, published, failed, unconfirmed };
}

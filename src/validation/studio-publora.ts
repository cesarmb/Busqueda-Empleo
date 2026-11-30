// Validación en la frontera de lo que responde Publora (003, research R1; constitución II). Un dato con otra forma se
// descarta en vez de suponerlo.
import type { PostMetrics, PostStatus, PublishingAccount } from "../domain/studio/publishing-port.js";

type Item = Record<string, unknown>;

function json(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

const record = (v: unknown): Item =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Item) : {};
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const count = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
const https = (v: unknown): string | null => {
  const s = str(v);
  return s.startsWith("https://") && URL.canParse(s) ? s : null;
};
const iso = (v: unknown): string | null => {
  const s = str(v);
  const t = Date.parse(s);
  return s !== "" && !Number.isNaN(t) ? new Date(t).toISOString() : null;
};

export function parseConnections(body: string): PublishingAccount[] {
  const list = record(json(body)).connections;
  if (!Array.isArray(list)) return [];
  const out: PublishingAccount[] = [];
  for (const raw of list) {
    const c = record(raw);
    const platformId = str(c.platformId);
    if (!/^linkedin-[A-Za-z0-9_-]{1,80}$/.test(platformId)) continue;
    const name = str(c.displayName) || str(c.username) || platformId;
    out.push({ platformId, name: name.slice(0, 120), tokenStatus: str(c.tokenStatus) || "unknown" });
  }
  return out;
}

export function parsePostGroupId(body: string): string | null {
  const id = str(record(json(body)).postGroupId);
  return /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : null;
}

const STATES: Readonly<Record<string, PostStatus["state"]>> = {
  draft: "draft",
  scheduled: "scheduled",
  published: "published",
  partially_published: "published",
  failed: "failed",
};

export function parsePostStatus(body: string): PostStatus | null {
  const data = record(json(body));
  const state = STATES[str(data.status)];
  if (state === undefined) return null;
  const post = record(Array.isArray(data.posts) ? data.posts[0] : undefined);
  const urn = str(post.postedId);
  const reason = str(post.error) || str(data.error);
  return {
    state,
    postUrn: /^urn:li:(share|ugcPost|activity):\d+$/.test(urn) ? urn : null,
    permalink: https(post.permalink),
    publishedAt: state === "published" ? iso(post.publishedAt) : null,
    reason: state === "failed" && reason !== "" ? reason.slice(0, 200) : null,
  };
}

export function parseCommentUrn(body: string): string | null {
  const urn = str(record(record(json(body)).comment).commentUrn);
  return urn.startsWith("urn:li:comment:") ? urn : null;
}

export function parseMetrics(body: string): PostMetrics {
  const m = record(record(json(body)).metrics);
  return {
    impressions: count(m.IMPRESSION),
    membersReached: count(m.MEMBERS_REACHED),
    reactions: count(m.REACTION),
    comments: count(m.COMMENT),
    reshares: count(m.RESHARE),
  };
}

/** El código y los datos de un error de Publora, sin mensajes libres (pueden repetir lo que se envió). */
export function parseError(body: string): {
  readonly code: string;
  readonly limit?: number;
  readonly used?: number;
  readonly maxDate?: string;
  readonly retryAfter?: number;
} {
  const data = record(json(body));
  const code = (str(data.code) || str(data.error)).slice(0, 80);
  const limit = count(data.limit);
  const used = count(data.used);
  const maxDate = iso(data.maxScheduledDate);
  const retryAfter = count(data.retryAfter);
  return {
    code,
    ...(limit === null ? {} : { limit }),
    ...(used === null ? {} : { used }),
    ...(maxDate === null ? {} : { maxDate }),
    ...(retryAfter === null ? {} : { retryAfter }),
  };
}

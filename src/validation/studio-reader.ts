// Validación en la frontera de lo que devuelven los actores de Apify que leen LinkedIn (003, research R8;
// constitución II). Lo que no tiene la forma esperada se descarta.
import type { ReadComment, ReadEngager, ReadPost, RecentPost } from "../domain/studio/reader-port.js";

type Item = Record<string, unknown>;

const record = (v: unknown): Item =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Item) : {};
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const count = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
const id = (v: unknown): string | null => {
  const s = typeof v === "number" ? String(v) : str(v);
  return /^\d{5,25}$/.test(s) ? s : null;
};
const https = (v: unknown): string | null => {
  const s = str(v);
  return s.startsWith("https://") && URL.canParse(s) ? s : null;
};

/** `{ date: "2026-12-01 16:00:00" }`, `{ timestamp }` o un texto ISO → ISO en UTC; null si no se entiende. */
export function actorDate(v: unknown): string | null {
  const r = record(v);
  if (typeof r.timestamp === "number") return new Date(r.timestamp).toISOString();
  const raw = str(typeof v === "string" ? v : r.date);
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(raw);
  if (m === null) return null;
  const date = new Date(`${m[1]}T${m[2]}.000Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function parsePostDetail(items: readonly Item[]): ReadPost | null {
  const raw = items[0];
  if (raw === undefined) return null;
  const post = record(raw.post);
  const author = record(raw.author);
  const stats = record(raw.stats);
  const urn = record(post.urn);
  const text = str(post.text);
  const authorName = str(author.name);
  const activity = id(urn.activity_urn);
  if ((text === "" && authorName === "") || activity === null) return null;
  return {
    text,
    authorName,
    postUrn: `urn:li:activity:${activity}`,
    reactions: count(stats.total_reactions),
    comments: count(stats.comments),
    reshares: count(stats.shares),
  };
}

export function parseRecentPosts(items: readonly Item[]): RecentPost[] {
  const out: RecentPost[] = [];
  for (const raw of items) {
    const activity = id(record(raw.urn).activity_urn);
    const postUrl = https(raw.url);
    if (activity === null || postUrl === null) continue;
    out.push({
      postUrl,
      postUrn: `urn:li:activity:${activity}`,
      text: str(raw.text),
      postedAt: actorDate(raw.posted_at),
    });
  }
  return out;
}

export function parseComments(items: readonly Item[], postUrn: string): ReadComment[] {
  const out: ReadComment[] = [];
  for (const raw of items) {
    if ("summary" in raw) continue;
    const commentId = id(raw.comment_id);
    const text = str(raw.text);
    if (commentId === null || text === "") continue;
    const author = record(raw.author);
    out.push({
      commentUrn: `urn:li:comment:(${postUrn},${commentId})`,
      authorName: str(author.name),
      authorHeadline: str(author.headline),
      authorUrl: https(author.profile_url),
      text,
      commentedAt: actorDate(raw.posted_at) ?? "",
      hasReplies: Array.isArray(raw.replies) && raw.replies.length > 0,
    });
  }
  return out;
}

/** Las personas de una corrida del actor de quién interactuó; sin nombre se descartan. */
export function parseEngagers(items: readonly Item[], kind: "liker" | "commenter"): ReadEngager[] {
  const out: ReadEngager[] = [];
  for (const raw of items) {
    const name = str(raw.name);
    if (name === "") continue;
    out.push({
      name: name.slice(0, 120),
      headline: str(raw.headline).slice(0, 300),
      company: str(raw.company) === "" ? null : str(raw.company).slice(0, 120),
      profileUrl: https(raw.profile_url ?? raw.url),
      kind,
    });
  }
  return out;
}

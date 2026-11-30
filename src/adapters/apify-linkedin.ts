// Lector de LinkedIn con actores de Apify sin cookies y el token de la persona (003, research R8,
// contracts/publishing-and-reading.md). Cada lectura es una corrida con costo: las rutas la llaman solo tras confirmar.

import type {
  LinkedInReader,
  ReadEngager,
  ReaderError,
  ReaderOutcome,
} from "../domain/studio/reader-port.js";
import { READER_LIMITS } from "../domain/studio/studio-apify-cost.js";
import {
  parseComments,
  parseEngagers,
  parsePostDetail,
  parseRecentPosts,
} from "../validation/studio-reader.js";
import type { ApifyClient, ApifyRun } from "./apify.js";

export const READER_ACTORS = {
  post: "apimaestro/linkedin-post-detail",
  recentPosts: "apimaestro/linkedin-profile-posts",
  comments: "apimaestro/linkedin-post-comments-replies-engagements-scraper-no-cookies",
  engagers: "scraping_solutions/linkedin-posts-engagers-likers-and-commenters-no-cookies",
} as const;

const POST_URN = /^urn:li:(?:activity|share|ugcPost):(\d+)$/;

function failure(run: Extract<ApifyRun, { ok: false }>): { readonly ok: false; readonly error: ReaderError } {
  const error: ReaderError =
    run.error === "expired" ? "expired" : run.error === "failed" ? "failed" : "unavailable";
  return { ok: false, error };
}

const clamp = (n: number, max: number) => Math.min(Math.max(1, Math.trunc(n)), max);

export function createApifyLinkedInReader(apify: ApifyClient): LinkedInReader {
  const run = (
    token: string,
    actor: string,
    input: Record<string, unknown>,
    maxItems: number,
    signal: AbortSignal,
  ) => apify.runActor(token, actor, input, { signal, maxItems });

  return {
    async post(
      token,
      postUrl,
      signal,
    ): Promise<ReaderOutcome<NonNullable<ReturnType<typeof parsePostDetail>>>> {
      const out = await run(token, READER_ACTORS.post, { post_urls: [postUrl] }, 1, signal);
      if (!out.ok) return failure(out);
      const post = parsePostDetail(out.items);
      return post === null ? { ok: false, error: "not_found" } : { ok: true, value: post };
    },
    async recentPosts(token, profileUrl, max, signal) {
      const limit = clamp(max, READER_LIMITS.recentPosts);
      const out = await run(token, READER_ACTORS.recentPosts, { username: profileUrl, limit }, limit, signal);
      return out.ok ? { ok: true, value: parseRecentPosts(out.items) } : failure(out);
    },
    async comments(token, postUrn, max, signal) {
      const m = POST_URN.exec(postUrn);
      if (m === null) return { ok: false, error: "not_found" };
      const limit = clamp(max, READER_LIMITS.comments);
      const input = { postIds: [m[1]], limit, sortOrder: "most relevant" };
      const out = await run(token, READER_ACTORS.comments, input, limit, signal);
      return out.ok ? { ok: true, value: parseComments(out.items, postUrn) } : failure(out);
    },
    async engagers(token, postUrl, max, signal) {
      const limit = clamp(max, READER_LIMITS.engagers);
      const people = new Map<string, ReadEngager>();
      for (const type of ["likers", "commenters"] as const) {
        const out = await run(
          token,
          READER_ACTORS.engagers,
          { urls: [postUrl], resultsLimit: limit, type },
          limit,
          signal,
        );
        // Una lista a medias engañaría: si falla una corrida, falla todo.
        if (!out.ok) return failure(out);
        for (const e of parseEngagers(out.items, type === "likers" ? "liker" : "commenter")) {
          const key = e.profileUrl ?? e.name;
          const seen = people.get(key);
          people.set(
            key,
            seen === undefined ? e : { ...seen, kind: seen.kind === e.kind ? seen.kind : "both" },
          );
        }
      }
      return { ok: true, value: [...people.values()] };
    },
  };
}

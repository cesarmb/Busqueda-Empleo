// Historias del Story Bank, cifradas (002, FR-007, FR-008, FR-027).
import type { Cipher } from "../../adapters/crypto.js";
import type { Clock, IdGenerator } from "../../domain/ports.js";
import type { Story, StoryInput } from "../../domain/studio/types.js";
import type { Database } from "../db.js";

export interface StudioStoriesRepo {
  /** Las más recientes primero. */
  list(userId: string): Story[];
  get(userId: string, id: string): Story | undefined;
  create(userId: string, story: StoryInput): Story;
  update(userId: string, id: string, story: StoryInput): boolean;
  remove(userId: string, id: string): boolean;
}

type Row = Record<string, unknown>;

export function createStudioStoriesRepo(
  db: Database,
  clock: Clock,
  ids: IdGenerator,
  cipher: Cipher,
): StudioStoriesRepo {
  const toStory = (r: Row): Story => ({
    id: String(r.id),
    ...(JSON.parse(cipher.decryptText(r.content as Uint8Array)) as StoryInput),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });
  const columns = "id, content, created_at, updated_at";
  const all = db.prepare(
    `SELECT ${columns} FROM studio_stories WHERE user_id = ? ORDER BY created_at DESC, rowid DESC`,
  );
  const one = db.prepare(`SELECT ${columns} FROM studio_stories WHERE user_id = ? AND id = ?`);
  const insert = db.prepare(
    "INSERT INTO studio_stories (id, user_id, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
  );
  const change = db.prepare(
    "UPDATE studio_stories SET content = ?, updated_at = ? WHERE user_id = ? AND id = ?",
  );
  const drop = db.prepare("DELETE FROM studio_stories WHERE user_id = ? AND id = ?");
  const seal = (story: StoryInput) =>
    cipher.encrypt(JSON.stringify({ topic: story.topic, question: story.question, answer: story.answer }));

  return {
    list(userId) {
      return all.all(userId).map(toStory);
    },
    get(userId, id) {
      const r = one.get(userId, id);
      return r === undefined ? undefined : toStory(r);
    },
    create(userId, story) {
      const id = ids.next();
      const now = clock.now().toISOString();
      insert.run(id, userId, seal(story), now, now);
      return { id, ...story, createdAt: now, updatedAt: now };
    },
    update(userId, id, story) {
      return Number(change.run(seal(story), clock.now().toISOString(), userId, id).changes) > 0;
    },
    remove(userId, id) {
      return Number(drop.run(userId, id).changes) > 0;
    },
  };
}

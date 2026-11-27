import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { Clock, IdGenerator, RandomSource } from "../domain/ports.js";

export const systemClock: Clock = {
  now: () => new Date(),
  async sleep(ms, signal) {
    signal?.throwIfAborted();
    try {
      await delay(ms, undefined, signal === undefined ? {} : { signal });
    } catch (err) {
      if (signal?.aborted) throw signal.reason;
      throw err;
    }
  },
};

export const nodeRandom: RandomSource = {
  bytes: (length) => randomBytes(length),
  int: (min, max) => randomInt(min, max + 1),
};

export const uuidIds: IdGenerator = {
  next: () => randomUUID(),
};

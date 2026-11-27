import type { PortalContext, PortalQuery } from "../../src/adapters/portals/types.js";
import type { HttpClient } from "../../src/domain/ports.js";
import { FakeClock } from "./fakes.js";

export const JAVA_CDMX: PortalQuery = {
  topic: "java",
  windowDays: 30,
  modalities: ["onsite", "hybrid", "remote"],
  location: "Ciudad de México",
};

export function portalContext(
  http: HttpClient,
  over: Partial<PortalContext> = {},
): PortalContext & {
  readonly progress: number[];
} {
  const progress: number[] = [];
  return {
    http,
    clock: new FakeClock("2026-11-27T18:00:00.000Z"),
    signal: new AbortController().signal,
    onProgress: (n) => progress.push(n),
    progress,
    ...over,
  };
}

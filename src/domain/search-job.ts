export type SearchStatus = "queued" | "running" | "done" | "done_with_failures" | "cancelled" | "failed";

/** FR-016d. */
export const MAX_ACTIVE_PER_USER = 2;

const TRANSITIONS: Readonly<Record<SearchStatus, readonly SearchStatus[]>> = {
  queued: ["running", "cancelled"],
  running: ["done", "done_with_failures", "failed", "cancelled"],
  done: [],
  done_with_failures: [],
  failed: [],
  cancelled: [],
};

export function canTransition(from: SearchStatus, to: SearchStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isTerminal(status: SearchStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

export function finalStatus(portals: readonly { readonly ok: boolean }[]): SearchStatus {
  const okCount = portals.filter((p) => p.ok).length;
  if (okCount === 0) return "failed";
  return okCount === portals.length ? "done" : "done_with_failures";
}

export function canStartAnother(activeForUser: number): boolean {
  return activeForUser < MAX_ACTIVE_PER_USER;
}

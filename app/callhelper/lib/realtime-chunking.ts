import { countWords } from "@/lib/live-analysis";

export const REALTIME_COMMIT_TARGET_MS = 12_000;
export const REALTIME_COMMIT_HARD_LIMIT_MS = 18_000;
export const REALTIME_COMMIT_BOUNDARY_MIN_MS = 6_000;
export const REALTIME_COMMIT_TARGET_WORDS = 24;
export const REALTIME_COMMIT_BOUNDARY_WORDS = 45;
export const REALTIME_COMMIT_HARD_MIN_WORDS = 8;

export type RealtimeCommitReason = "semantic-boundary" | "target" | "hard-limit";

/**
 * gpt-live-transcribe streams deltas before an audio turn is committed. With
 * turn_detection disabled the browser must commit the buffer itself, otherwise
 * the UI has a partial forever and live analysis never receives a confirmed turn.
 */
export function realtimeCommitReason(
  partial: string,
  elapsedMs: number,
): RealtimeCommitReason | null {
  const normalized = partial.trim();
  const wordCount = countWords(normalized);
  if (wordCount < REALTIME_COMMIT_HARD_MIN_WORDS) return null;

  const semanticBoundary = /[.!?…]["'»)]?$/u.test(normalized);
  if (
    elapsedMs >= REALTIME_COMMIT_BOUNDARY_MIN_MS
    && wordCount >= REALTIME_COMMIT_BOUNDARY_WORDS
    && semanticBoundary
  ) return "semantic-boundary";

  if (elapsedMs >= REALTIME_COMMIT_TARGET_MS && wordCount >= REALTIME_COMMIT_TARGET_WORDS) {
    return "target";
  }
  if (elapsedMs >= REALTIME_COMMIT_HARD_LIMIT_MS) return "hard-limit";
  return null;
}

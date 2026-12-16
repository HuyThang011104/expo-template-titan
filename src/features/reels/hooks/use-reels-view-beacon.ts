/**
 * Reels view-count beacon (R5).
 *
 * Fires `POST /posts/:id/view { durationMs }` (proposed contract, TBD-backend)
 * once per `(postId, session)` when the page stays active for `watchMs`
 * (default 2000ms). Leaving before the threshold cancels (skip — no beacon).
 * Transport/HTTP failures (including 429) drop silently: view-count must
 * never block playback or retry noisily. No PII in the payload.
 */

import { useEffect } from "react";

import { client, endpoints } from "@/shared/api";

import { logReelView } from "../analytics";

export const REELS_VIEW_WATCH_MS = 2000;

const sentInSession = new Set<string>();

export function useReelsViewBeacon(
  postId: string,
  isActive: boolean,
  watchMs = REELS_VIEW_WATCH_MS,
  fetchImpl?: typeof fetch,
): void {
  useEffect(() => {
    if (!isActive || sentInSession.has(postId)) return;
    const timer = setTimeout(() => {
      if (sentInSession.has(postId)) return;
      sentInSession.add(postId);
      void (async () => {
        try {
          await client.post(
            endpoints.postView(postId),
            { durationMs: watchMs },
            fetchImpl ? { fetchImpl } : undefined,
          );
          logReelView(postId, watchMs);
        } catch {
          // Drop silently (offline / 429 / backend TBD) — never retry beacons.
        }
      })();
    }, watchMs);
    return () => {
      clearTimeout(timer);
    };
  }, [postId, isActive, watchMs, fetchImpl]);
}

/** Test-only reset of the per-session dedupe set. */
export function resetReelsViewBeaconForTests(): void {
  sentInSession.clear();
}

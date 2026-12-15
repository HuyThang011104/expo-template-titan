/**
 * Reels resilience helpers (R6).
 *
 * Pure functions so the expiry-timer window and the remount cap are
 * unit-testable without a native player (same discipline as VF6).
 */

export const REELS_EXPIRY_SKEW_MS = 5 * 60_000;
export const REELS_EXPIRY_WINDOW_MS = 10 * 60_000;
/** Player-error remounts before the page holds a manual Retry. */
export const REELS_MAX_REMOTE_RETRY = 2;

/**
 * Milliseconds until the signed URL should refresh (`expiresAt - skew`),
 * or `null` when no timer applies: missing/unparsable expiry, already past
 * the skew (the cache treats it as expired), or too far out (refresh later,
 * not now — avoids stray long-lived timers).
 */
export function msUntilVideoRefresh(
  expiresAt: string | null | undefined,
  nowMs = Date.now(),
  skewMs = REELS_EXPIRY_SKEW_MS,
  windowMs = REELS_EXPIRY_WINDOW_MS,
): number | null {
  if (typeof expiresAt !== "string") return null;
  const expiry = Date.parse(expiresAt);
  if (!Number.isFinite(expiry)) return null;
  const ms = expiry - nowMs - skewMs;
  if (!Number.isFinite(ms) || ms <= 0 || ms > windowMs) return null;
  return ms;
}

/** True while another silent remount is allowed after a player error. */
export function canRemountPlayer(retryCount: number): boolean {
  return retryCount < REELS_MAX_REMOTE_RETRY;
}

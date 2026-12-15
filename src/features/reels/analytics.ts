/**
 * Reels analytics stub (R5).
 *
 * Logs in dev only with no network calls; signature stays for later wiring.
 * Mirrors `features/feed/analytics.ts` + `features/moderation/analytics.ts`.
 * Never pass captions, tokens, or message bodies — ids and counts only.
 */

import { logger } from "@/shared/observability/logger";

export function logReelsOpen(): void {
  logger.debug("[reels] open");
}

export function logReelsPageView(postId: string, index: number, orientation: string): void {
  logger.debug("[reels] page view", { postId, index, orientation });
}

export function logReelPlay(postId: string): void {
  logger.debug("[reels] play", { postId });
}

export function logReelPause(postId: string): void {
  logger.debug("[reels] pause", { postId });
}

export function logReelX2Enter(postId: string): void {
  logger.debug("[reels] x2 enter", { postId });
}

export function logReelX2Exit(postId: string): void {
  logger.debug("[reels] x2 exit", { postId });
}

export function logReelSeek(postId: string, fromSeconds: number, toSeconds: number): void {
  logger.debug("[reels] seek", { postId, fromSeconds, toSeconds });
}

export function logReelLike(postId: string): void {
  logger.debug("[reels] like", { postId });
}

export function logReelCommentOpen(postId: string): void {
  logger.debug("[reels] comment open", { postId });
}

export function logReelShare(postId: string): void {
  logger.debug("[reels] share", { postId });
}

export function logReelSave(postId: string): void {
  logger.debug("[reels] save", { postId });
}

export function logReelFollow(authorId: string): void {
  logger.debug("[reels] follow", { authorId });
}

export function logReelSkip(postId: string, watchMs: number): void {
  logger.debug("[reels] skip", { postId, watchMs });
}

export function logReelHide(postId: string): void {
  logger.debug("[reels] hide", { postId });
}

export function logReelReport(postId: string): void {
  logger.debug("[reels] report", { postId });
}

export function logReelSafetyAction(action: "block" | "mute", authorId: string): void {
  logger.debug("[reels] safety action", { action, authorId });
}

/** View-count beacon fired (client-side; the POST itself carries only ids). */
export function logReelView(postId: string, watchMs: number): void {
  logger.debug("[reels] view", { postId, watchMs });
}

export function logReelPlaybackError(postId: string): void {
  logger.debug("[reels] playback error", { postId });
}

export function logReelPlaybackExpiredRefresh(postId: string): void {
  logger.debug("[reels] playback expired refresh", { postId });
}

// Public API for `features/reels`.
// R0–R3: reels feed query + pager viewer. R4: overlay + comments.
// R5: moderation sheet + view beacon. R6: resilience helpers.
export { ReelsScreen } from "./screens/reels-screen";
export { ReelsPager, isNearViewport } from "./components/reels-pager";
export { ReelsPage } from "./components/reels-page";
export { ReelsSkeleton } from "./components/reels-skeleton";
export {
  ReelsOverlay,
  ReelsScrubBar,
  ReelsX2Badge,
} from "./components/reels-overlay";
export { ReelsCommentSheet } from "./components/reels-comment-sheet";
export { ReelsMoreSheet } from "./components/reels-more-sheet";
export { fetchReelsPage, isReelsPost, useReelsFeed, type ReelsPage as ReelsFeedPage } from "./queries/use-reels-feed";
export { pickReelsActiveIndex, useReelsActiveIndex } from "./hooks/use-reels-active-index";
export { useReelsViewBeacon, resetReelsViewBeaconForTests, REELS_VIEW_WATCH_MS } from "./hooks/use-reels-view-beacon";
export {
  createReelsGestureResolver,
  resolveDoubleTap,
  DOUBLE_TAP_WINDOW_MS,
  LONG_PRESS_MS,
} from "./lib/reels-gesture";
export {
  canRemountPlayer,
  msUntilVideoRefresh,
  REELS_EXPIRY_SKEW_MS,
  REELS_EXPIRY_WINDOW_MS,
  REELS_MAX_REMOTE_RETRY,
} from "./lib/reels-resilience";
export {
  logReelCommentOpen,
  logReelFollow,
  logReelHide,
  logReelLike,
  logReelPause,
  logReelPlay,
  logReelPlaybackError,
  logReelPlaybackExpiredRefresh,
  logReelReport,
  logReelSafetyAction,
  logReelSave,
  logReelSeek,
  logReelShare,
  logReelSkip,
  logReelView,
  logReelsOpen,
  logReelsPageView,
  logReelX2Enter,
  logReelX2Exit,
} from "./analytics";

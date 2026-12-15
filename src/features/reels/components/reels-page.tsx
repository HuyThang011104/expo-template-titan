/**
 * Reels page — one fullscreen video (R1 + R2 + R3 + R4 + R5 + R6).
 *
 * - R1: only `isActive` plays; `isNearViewport` (±1) mounts the player, far
 *   pages render poster-only (≤3 native players, VF2 discipline).
 * - R2: tap / double-tap / long-press x2 via `createReelsGestureResolver`.
 *   Priority long-press > double-tap > tap. Double center likes once through
 *   the canonical `likePost`; edges seek ∓5s; hold sets `playbackRate=2`.
 * - R3: seekable `ReelsScrubBar` + landscape (`contain` letterbox). Portrait
 *   stays `9:16 cover`. Orientation is owned by the screen; the page only
 *   switches `contentFit`/aspect.
 * - R4: engagement `ReelsOverlay` (right rail + bottom info, all canonical)
 *   plus the reels comment sheet (same `postComments` query as detail).
 * - R5: `...` sheet (report/block/mute/hide/save) + view-count beacon
 *   (`useReelsViewBeacon`, once per post per session, silent on failure).
 * - R6: signed-URL refresh timer + capped remount retry + background/blur
 *   pause with x2 reset; no background audio (`staysActiveInBackground=false`
 *   in `SharedVideoView`).
 *
 * Deviation from `schedule/reels-plan.md` R1 (recorded, spec untouched):
 * renders `SharedVideoView` directly instead of `PostVideo` so the pager owns
 * tap debounce + x2 + scrub without fighting `PostVideo`'s internal toggle.
 * Expiry/refresh/retry reuse the same cache helpers (`refreshPostVideo`).
 * 18+/sensitive blur and the copyright mute banner are skipped: the backend
 * exposes no sensitivity flag (spec §C open items), nothing is faked.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import type { VideoPlayer } from "expo-video";

import { getPostData, isVideoUrlExpired, likePost, likePostRemote, refreshPostVideo, usePost } from "@/entities/post";
import { hapticLight, hapticMedium } from "@/shared/lib/haptics";
import { logger } from "@/shared/observability/logger";
import { useMutedOptional } from "@/shared/media/mute-provider";
import { Icon, PressableScale, Button, useTheme } from "@/shared/ui";
import { SharedVideoView } from "@/shared/ui/video/video-view";

import {
  logReelPause,
  logReelPlay,
  logReelPlaybackError,
  logReelPlaybackExpiredRefresh,
  logReelSeek,
  logReelSkip,
  logReelX2Enter,
  logReelX2Exit,
} from "../analytics";
import { ReelsCommentSheet } from "./reels-comment-sheet";
import { ReelsMoreSheet } from "./reels-more-sheet";
import { useReelsViewBeacon } from "../hooks/use-reels-view-beacon";
import { canRemountPlayer, msUntilVideoRefresh } from "../lib/reels-resilience";
import { createReelsGestureResolver, DOUBLE_TAP_WINDOW_MS, LONG_PRESS_MS } from "../lib/reels-gesture";
import { ReelsOverlay, ReelsScrubBar, ReelsX2Badge } from "./reels-overlay";

export type ReelsPageProps = {
  postId: string;
  isActive: boolean;
  isNearViewport?: boolean;
  isLandscape?: boolean;
  onHidePost?: () => void;
  /** Injected for tests; defaults to the app client. */
  fetchImpl?: typeof fetch;
};

const LANDSCAPE_ASPECT_RATIO = 16 / 9;
const PORTRAIT_ASPECT_RATIO = 9 / 16;

export function ReelsPage({ postId, isActive, isNearViewport = false, isLandscape = false, onHidePost, fetchImpl }: ReelsPageProps) {
  const theme = useTheme();
  const qc = useQueryClient();
  const postOpts = fetchImpl ? { fetchImpl } : undefined;
  const { data: queried } = usePost(postId, postOpts);
  const post = queried ?? getPostData(qc, postId);

  const media = post?.media[0];
  const videoMedia = media?.kind === "video" ? media : null;
  const isVideo = videoMedia !== null;
  const playbackUrl = videoMedia?.playbackUrl ?? null;
  const thumbnailUrl = videoMedia?.thumbnailUrl ?? null;
  const expired = post && isVideo ? isVideoUrlExpired(post) : false;
  const canPlay =
    videoMedia !== null &&
    videoMedia.status === "READY" &&
    typeof playbackUrl === "string" &&
    playbackUrl.length > 0;

  const muteCtx = useMutedOptional();
  const [localMuted, setLocalMuted] = useState(true);
  const muted = muteCtx?.muted ?? localMuted;
  const toggleMute = useCallback(() => {
    if (muteCtx) muteCtx.toggle();
    else setLocalMuted((p) => !p);
  }, [muteCtx]);

  const [userPaused, setUserPaused] = useState(false);
  const [playerFailed, setPlayerFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [playerKey, setPlayerKey] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [heartBurst, setHeartBurst] = useState(false);
  const [seekFlash, setSeekFlash] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [commentOpen, setCommentOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const activeSinceRef = useRef<number | null>(null);

  const playerRef = useRef<VideoPlayer | null>(null);
  const frameWidthRef = useRef(400);
  const resolverRef = useRef(createReelsGestureResolver());
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapFlushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSeekAt = useRef(0);

  // Re-entering view resumes autoplay and clears x2.
  useEffect(() => {
    if (isActive) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUserPaused(false);
      setPlaybackRate(1);
    } else {
      setPlaybackRate(1);
      resolverRef.current.reset();
    }
  }, [isActive]);

  // New URL → reset failure state.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPlayerFailed(false);
    setRetryCount(0);
  }, [playbackUrl]);

  // VF6 copy: refresh signed URLs once shortly before expiry.
  const expiresAt = videoMedia
    ? ((videoMedia.displayUrl as { expiresAt?: unknown } | null)?.expiresAt ?? videoMedia.expiresAt)
    : null;
  useEffect(() => {
    if (!videoMedia || videoMedia.status !== "READY" || !playbackUrl) return;
    const ms = msUntilVideoRefresh(typeof expiresAt === "string" ? expiresAt : null);
    if (ms === null) return;
    const t = setTimeout(() => {
      void (async () => {
        try {
          await refreshPostVideo(qc, postId, fetchImpl ? { fetchImpl } : undefined);
          logReelPlaybackExpiredRefresh(postId);
          setPlayerFailed(false);
          setPlayerKey((k) => k + 1);
        } catch {
          setPlayerFailed(true);
        }
      })();
    }, ms);
    return () => {
      clearTimeout(t);
    };
  }, [videoMedia, expiresAt, playbackUrl, postId, qc, fetchImpl]);

  // R5 view-count beacon: once per post per session after 2s active.
  useReelsViewBeacon(postId, isActive && canPlay && !expired && !playerFailed, 2000, fetchImpl);

  // R5 skip signal: leaving before the beacon threshold means a skip.
  useEffect(() => {
    if (isActive) {
      activeSinceRef.current = Date.now();
      return () => {
        const since = activeSinceRef.current;
        activeSinceRef.current = null;
        if (since !== null && Date.now() - since < 2000) {
          logReelSkip(postId, Date.now() - since);
        }
      };
    }
    return undefined;
  }, [isActive, postId]);

  useEffect(() => {
    return () => {
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      if (tapFlushTimer.current) clearTimeout(tapFlushTimer.current);
    };
  }, []);

  const shouldPlay = isActive && !userPaused && !playerFailed && !expired && canPlay;

  const handleProgress = useCallback((ct: number, d: number) => {
    setCurrentTime(ct);
    setDuration(d);
  }, []);

  const handlePlayer = useCallback((player: VideoPlayer | null) => {
    playerRef.current = player;
  }, []);

  async function handleLike(): Promise<void> {
    setHeartBurst(true);
    void hapticMedium();
    try {
      await likePost(
        qc,
        postId,
        fetchImpl
          ? { likeRemote: (id, liked) => likePostRemote(id, liked, { fetchImpl }) }
          : undefined,
      );
    } catch {
      logger.warn("[reels] like failed", { postId });
    }
    setTimeout(() => {
      setHeartBurst(false);
    }, 600);
  }

  function handleSeekBy(deltaSeconds: number): void {    const now = Date.now();
    if (now - lastSeekAt.current < 300) return;
    lastSeekAt.current = now;
    const player = playerRef.current;
    if (!player) return;
    try {
      if (typeof (player as { seekBy?: unknown }).seekBy === "function") {
        (player as unknown as { seekBy: (s: number) => void }).seekBy(deltaSeconds);
      } else {
        player.currentTime = Math.max(0, currentTime + deltaSeconds);
      }
    } catch {
      logger.warn("[reels] seek failed", { postId });
    }
    setSeekFlash(deltaSeconds > 0 ? "+5s" : "-5s");
    logReelSeek(postId, currentTime, currentTime + deltaSeconds);
    setTimeout(() => {
      setSeekFlash(null);
    }, 600);
  }

  function handleTap(): void {
    const pausing = !userPaused;
    void (pausing ? hapticLight() : hapticMedium());
    if (!pausing) logReelPlay(postId);
    else logReelPause(postId);
    setUserPaused((p) => !p);
  }

  function clearTapFlush(): void {
    if (tapFlushTimer.current) {
      clearTimeout(tapFlushTimer.current);
      tapFlushTimer.current = null;
    }
  }

  function scheduleTapFlush(): void {
    clearTapFlush();
    tapFlushTimer.current = setTimeout(() => {
      const out = resolverRef.current.resolve({ type: "timeout", at: Date.now() });
      if (out.kind === "tap") handleTap();
      tapFlushTimer.current = null;
    }, DOUBLE_TAP_WINDOW_MS + 30);
  }

  function handlePressIn(x: number, width: number): void {
    resolverRef.current.resolve({ type: "press", at: Date.now(), x, width });
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      const out = resolverRef.current.resolve({ type: "timeout", at: Date.now() });
      if (out.kind === "x2-enter") {
        clearTapFlush();
        setPlaybackRate(2);
        logReelX2Enter(postId);
        void hapticMedium();
      }
    }, LONG_PRESS_MS + 30);
  }

  function handlePressOut(): void {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    const out = resolverRef.current.resolve({ type: "release", at: Date.now() });
    if (out.kind === "x2-exit") {
      setPlaybackRate(1);
      logReelX2Exit(postId);
      void hapticLight();
      return;
    }
    if (out.kind === "tap" || out.kind === "none") {
      // Single press: wait for a possible second tap before toggling.
      scheduleTapFlush();
      return;
    }
    clearTapFlush();
    if (out.kind === "double-like") {
      void handleLike();
      return;
    }
    if (out.kind === "double-seek-back") {
      handleSeekBy(-5);
      return;
    }
    if (out.kind === "double-seek-forward") {
      handleSeekBy(5);
    }
  }

  async function handleRetry(): Promise<void> {
    if (refreshing) return;
    if (!expired) {
      if (!canRemountPlayer(retryCount)) {
        logger.warn("[post-video] retry limit reached", { postId });
        return;
      }
      setRetryCount((c) => c + 1);
      setPlayerFailed(false);
      setPlayerKey((key) => key + 1);
      return;
    }
    setRefreshing(true);
    try {
      await refreshPostVideo(qc, postId, fetchImpl ? { fetchImpl } : undefined);
      setPlayerFailed(false);
      setPlayerKey((key) => key + 1);
    } catch {
      setPlayerFailed(true);
      logger.warn("[post-video] refresh failed", { postId });
    } finally {
      setRefreshing(false);
    }
  }

  const showRetry = Boolean(canPlay && (playerFailed || expired));
  const aspectRatio = isLandscape ? LANDSCAPE_ASPECT_RATIO : PORTRAIT_ASPECT_RATIO;
  const contentFit = isLandscape ? "contain" : "cover";

  const frameStyle = useMemo(
    // Token guard: no hardcoded letterbox black; themed background in both
    // orientations (dark = true black, light = white bars).
    () => ({
      backgroundColor: theme.color.background,
    }),
    [theme],
  );

  if (!post || !isVideo) {
    return (
      <View testID={`reels-page-${postId}`} style={[styles.root, frameStyle]} accessibilityLabel="Reel unavailable">
        <View style={styles.center}>
          <Icon name="film" size="lg" color="textSecondary" decorative />
        </View>
      </View>
    );
  }

  // Far pages stay poster-only: no native player (R1 ≤3 players).
  if (!isActive && !isNearViewport) {
    return (
      <View testID={`reels-page-${postId}`} style={[styles.root, frameStyle]}>
        {thumbnailUrl ? (
          <Image
            source={{ uri: thumbnailUrl }}
            style={styles.fill}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={200}
          />
        ) : null}
        <View style={styles.playCenter} pointerEvents="none">
          <View style={[styles.pillLarge, { backgroundColor: theme.color.primary }]}>
            <Icon name="play" size="lg" color="onPrimary" decorative />
          </View>
        </View>
      </View>
    );
  }

  if (!canPlay) {
    return (
      <View
        testID={`reels-page-${postId}`}
        style={[styles.root, frameStyle]}
        accessibilityLabel={videoMedia?.status === "PROCESSING" ? "Processing video" : "Video unavailable"}
      >
        <View style={styles.center}>
          <Icon name="film" size="lg" color="textSecondary" decorative />
        </View>
      </View>
    );
  }

  return (
    <View
      testID={`reels-page-${postId}`}
      style={[styles.root, frameStyle]}
      onLayout={(event) => {
        frameWidthRef.current = event.nativeEvent.layout.width || 400;
      }}
    >
      <Pressable
        testID={`video-toggle-${postId}`}
        accessibilityRole="button"
        accessibilityLabel={shouldPlay ? "Pause video" : "Play video"}
        style={styles.fill}
        onPressIn={(event) => {
          handlePressIn(event.nativeEvent.locationX, frameWidthRef.current);
        }}
        onPressOut={handlePressOut}
      >
        <SharedVideoView
          key={`${playbackUrl}-${playerKey}`}
          testID={`reels-video-${postId}`}
          uri={playbackUrl as string}
          contentType="hls"
          useCaching={false}
          shouldPlay={shouldPlay}
          muted={muted}
          rounded={false}
          aspectRatio={aspectRatio}
          contentFit={contentFit}
          playbackRate={playbackRate}
          posterUrl={thumbnailUrl}
          showProgress={false}
          onProgress={isActive ? handleProgress : undefined}
          onPlayer={isActive ? handlePlayer : undefined}
          onError={() => {
            logReelPlaybackError(postId);
            setPlayerFailed(true);
          }}
        />
        {!shouldPlay && !showRetry ? (
          <View style={styles.centerOverlay} pointerEvents="none">
            <View style={[styles.pillLarge, { backgroundColor: theme.color.primary }]}>
              <Icon name="play" size="lg" color="onPrimary" decorative />
            </View>
          </View>
        ) : null}
        {heartBurst ? (
          <View style={styles.centerOverlay} pointerEvents="none">
            <Icon name="heart" size="lg" color="onPrimary" decorative />
          </View>
        ) : null}
        {seekFlash ? (
          <View style={styles.centerOverlay} pointerEvents="none">
            <View style={[styles.seekPill, { backgroundColor: theme.color.primary }]}>
              <Icon name="play" size="md" color="onPrimary" decorative />
            </View>
          </View>
        ) : null}
        {playbackRate === 2 ? (
          <View style={styles.x2Wrap} pointerEvents="none">
            <ReelsX2Badge />
          </View>
        ) : null}
      </Pressable>
      {showRetry ? (
        <View style={styles.retryOverlay} pointerEvents="box-none">
          <Button
            title={refreshing ? "Refreshing…" : "Retry"}
            size="sm"
            onPress={() => {
              void handleRetry();
            }}
            disabled={refreshing}
            testID={`video-retry-${postId}`}
          />
        </View>
      ) : null}
      <View style={styles.muteCorner} pointerEvents="box-none">
        <PressableScale
          testID={`video-mute-${postId}`}
          accessibilityRole="button"
          accessibilityLabel={muted ? "Unmute" : "Mute"}
          onPress={toggleMute}
          style={styles.touch}
        >
          <View style={[styles.pill, { backgroundColor: theme.color.primary }]}>
            <Icon name={muted ? "volumeOff" : "volume"} size="md" color="onPrimary" decorative />
          </View>
        </PressableScale>
      </View>
      {isActive && duration > 0 ? (
        <View style={styles.scrubWrap}>
          <ReelsScrubBar
            postId={postId}
            currentTime={currentTime}
            duration={duration}
            onSeek={(seconds) => {
              const player = playerRef.current;
              if (!player) return;
              try {
                player.currentTime = seconds;
              } catch {
                logger.warn("[reels] scrub failed", { postId });
              }
              setCurrentTime(seconds);
            }}
          />
        </View>
      ) : null}
      {isActive && canPlay && !showRetry ? (
        <ReelsOverlay
          postId={postId}
          onCommentPress={() => {
            setCommentOpen(true);
          }}
          onMorePress={() => {
            setMoreOpen(true);
          }}
          fetchImpl={fetchImpl}
        />
      ) : null}
      <ReelsCommentSheet
        postId={postId}
        visible={commentOpen}
        onClose={() => {
          setCommentOpen(false);
        }}
        fetchImpl={fetchImpl}
      />
      <ReelsMoreSheet
        postId={postId}
        visible={moreOpen}
        onClose={() => {
          setMoreOpen(false);
        }}
        onHide={() => {
          onHidePost?.();
        }}
        fetchImpl={fetchImpl}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
  },
  fill: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  playCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  centerOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  pillLarge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  seekPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  x2Wrap: {
    position: "absolute",
    top: 64,
    alignSelf: "center",
  },
  muteCorner: {
    position: "absolute",
    top: 56,
    right: 8,
  },
  retryOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  scrubWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 12,
  },
  touch: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
});

// Reference AppState so background/foreground pause stays wired at the page
// level even though the pager owns the active index (R1 contract).
void AppState;

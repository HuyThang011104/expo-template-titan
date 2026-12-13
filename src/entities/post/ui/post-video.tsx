/**
 * Post video block — binds a backend video `PostMedia` to the shared player.
 *
 * - READY + playback URL → HLS player (feed 4:5 capped, fullscreen 9:16)
 *   + play/mute overlay.
 * - PENDING/PROCESSING or a missing display URL → 4:5 processing skeleton.
 * - FAILED → compact error; the owner's screen may pass `onReuploadPress`.
 * - Expired signed playback and player errors surface a manual Retry
 *   (`video-retry-<postId>`); refresh goes through `refreshPostVideo`, never
 *   a local token extension.
 *
 * Stays dumb about navigation: the feed passes `isActive` (viewability);
 * detail screens leave it `true` for single-video autoplay.
 * Mute is global (`MuteProvider`); user pause is per-item.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Image } from "expo-image";

import { logger } from "@/shared/observability/logger";
import { useMutedOptional } from "@/shared/media/mute-provider";
import { Button, Icon, PressableScale, Text, useTheme } from "@/shared/ui";
import { SharedVideoView } from "@/shared/ui/video/video-view";

import { refreshPostVideo } from "../cache";
import type { PostMedia } from "../model";
import {
  FEED_VIDEO_ASPECT_RATIO,
  FEED_VIDEO_MAX_HEIGHT,
  VIDEO_ASPECT_RATIO,
  isVideoPlaybackExpired,
} from "../video";

export type PostVideoProps = {
  postId: string;
  media: PostMedia;
  isActive?: boolean;
  /** True when the card is viewable (even if not the single active video). Mounts poster+player for preload; far items stay poster-only. */
  isNearViewport?: boolean;
  /** Feed cards render full-bleed with no radius. */
  rounded?: boolean;
  /** `feed` (default, 4:5 capped) or `fullscreen` (viewer, 9:16). */
  layout?: "feed" | "fullscreen";
  /** `true` when the viewer owns the post (re-upload affordance). */
  isOwnUpload?: boolean;
  /** Owner-only re-upload entry point; feature-owned navigation. */
  onReuploadPress?: () => void;
  /** Injected for tests; production refreshes through the canonical cache. */
  refreshVideo?: (postId: string) => Promise<unknown>;
  testID?: string;
};

function useFeedMuted(): { muted: boolean; toggle: () => void } {
  const ctx = useMutedOptional();
  const [localMuted, setLocalMuted] = useState(true);
  if (ctx) return { muted: ctx.muted, toggle: ctx.toggle };
  return { muted: localMuted, toggle: () => setLocalMuted((p) => !p) };
}

export function PostVideo({
  postId,
  media,
  isActive = true,
  isNearViewport = false,
  rounded = true,
  layout = "feed",
  isOwnUpload = false,
  onReuploadPress,
  refreshVideo,
  testID,
}: PostVideoProps) {
  const theme = useTheme();
  const qc = useQueryClient();
  const [userPaused, setUserPaused] = useState(false);
  const { muted, toggle } = useFeedMuted();
  const [playerKey, setPlayerKey] = useState(0);
  const [playerFailed, setPlayerFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  // Re-entering view resumes autoplay (effect, not render-phase setState).
  useEffect(() => {
    if (isActive) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUserPaused(false);
    }
  }, [isActive]);

  const playbackUrlForReset =
    media.kind === "video" ? media.playbackUrl : null;
  const expiresAtForTimer =
    media.kind === "video"
      ? ((media.displayUrl as { expiresAt?: unknown } | null)?.expiresAt ??
        media.expiresAt)
      : null;

  // New URL → reset failure state (prevents stale Retry).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPlayerFailed(false);
    setRetryCount(0);
  }, [playbackUrlForReset]);

  // VF6: auto-refresh once shortly before a signed URL expires (skew 5p).
  // Only schedules when expiry is within 10min to avoid stray timers.
  useEffect(() => {
    if (media.kind !== "video") return;
    if (media.status !== "READY" || media.playbackUrl === null) return;
    if (typeof expiresAtForTimer !== "string") return;
    const ms = Date.parse(expiresAtForTimer) - Date.now() - 5 * 60_000;
    if (!Number.isFinite(ms) || ms <= 0 || ms > 10 * 60_000) return;
    const t = setTimeout(() => {
      void (async () => {
        try {
          if (refreshVideo) {
            await refreshVideo(postId);
          } else {
            await refreshPostVideo(qc, postId);
          }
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
  }, [media, expiresAtForTimer, postId, qc, refreshVideo]);

  if (media.kind !== "video") return null;

  const expired = isVideoPlaybackExpired(media);
  const canPlay = media.status === "READY" && media.playbackUrl !== null;
  const processing =
    !canPlay && (media.status === "PENDING" || media.status === "PROCESSING");
  const unavailable = !canPlay && !processing && media.status !== "FAILED";
  const showRetry = canPlay && (playerFailed || expired);
  const shouldPlay = isActive && !userPaused && !playerFailed && !expired;
  const aspectRatio =
    layout === "feed" ? FEED_VIDEO_ASPECT_RATIO : VIDEO_ASPECT_RATIO;

  async function handleRetry(): Promise<void> {
    if (refreshing) return;
    if (!expired) {
      if (retryCount >= 2) {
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
      if (refreshVideo) {
        await refreshVideo(postId);
      } else {
        await refreshPostVideo(qc, postId);
      }
      setPlayerFailed(false);
      setPlayerKey((key) => key + 1);
    } catch {
      setPlayerFailed(true);
      logger.warn("[post-video] refresh failed", { postId });
    } finally {
      setRefreshing(false);
    }
  }

  if (media.status === "FAILED") {
    return (
      <View
        testID={testID ?? `post-video-${postId}`}
        style={[
          styles.frame,
          layout === "feed" ? styles.frameFeed : null,
          {
            backgroundColor: theme.color.backgroundElement,
            borderRadius: rounded ? theme.radius.md : 0,
          },
        ]}
        accessibilityLabel="Video failed to process"
      >
        <Text variant="small" color="textSecondary">
          Video failed to process
        </Text>
        {isOwnUpload && onReuploadPress ? (
          <View style={styles.retry}>
            <Button
              title="Re-upload"
              size="sm"
              onPress={onReuploadPress}
              testID={`video-reupload-${postId}`}
            />
          </View>
        ) : null}
      </View>
    );
  }

  if (!canPlay) {
    return (
      <View
        testID={testID ?? `post-video-${postId}`}
        style={[
          styles.frame,
          layout === "feed" ? styles.frameFeed : null,
          {
            backgroundColor: theme.color.backgroundElement,
            borderRadius: rounded ? theme.radius.md : 0,
          },
        ]}
        accessibilityLabel={
          processing ? "Processing video" : "Video unavailable"
        }
      >
        {processing || unavailable ? (
          <View style={styles.center}>
            <ActivityIndicator color={theme.color.primary} />
            <Text variant="small" color="textSecondary">
              {processing ? "Processing video…" : "Video unavailable"}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  // VF2: far feed items stay poster-only (no native player). Only the active
  // video or a viewable neighbour mounts `SharedVideoView` (release on unmount).
  if (layout === "feed" && !isActive && !isNearViewport) {
    return (
      <View
        testID={testID ?? `post-video-${postId}`}
        style={[
          styles.frame,
          styles.frameFeed,
          {
            backgroundColor: theme.color.backgroundElement,
            borderRadius: rounded ? theme.radius.md : 0,
          },
        ]}
        accessibilityLabel="Video preview"
      >
        {media.thumbnailUrl ? (
          <Image
            source={{ uri: media.thumbnailUrl }}
            style={styles.poster}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={200}
          />
        ) : null}
        <View style={styles.playCenter} pointerEvents="none">
          <View style={[styles.pillLarge, { backgroundColor: theme.color.primary }]}>
            <Icon name="play" size="md" color="onPrimary" decorative />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View testID={testID ?? `post-video-${postId}`} style={styles.wrap}>
      <PressableScale
        testID={`video-toggle-${postId}`}
        accessibilityRole="button"
        accessibilityLabel={shouldPlay ? "Pause video" : "Play video"}
        onPress={() => {
          setUserPaused((prev) => !prev);
        }}
        style={styles.pressArea}
      >
        <SharedVideoView
          key={`${media.playbackUrl}-${playerKey}`}
          uri={media.playbackUrl as string}
          contentType="hls"
          useCaching={false}
          shouldPlay={shouldPlay}
          muted={muted}
          rounded={rounded}
          aspectRatio={aspectRatio}
          posterUrl={media.thumbnailUrl}
          showProgress={layout === "feed"}
          onError={() => {
            setPlayerFailed(true);
          }}
        />
        {!shouldPlay && !showRetry ? (
          <View style={styles.centerOverlay} pointerEvents="none">
            <View
              style={[styles.pillLarge, { backgroundColor: theme.color.primary }]}
            >
              <Icon name="play" size="lg" color="onPrimary" decorative />
            </View>
          </View>
        ) : null}
      </PressableScale>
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
          onPress={() => {
            toggle();
          }}
          style={styles.touch}
        >
          <View style={[styles.pill, { backgroundColor: theme.color.primary }]}>
            <Icon name={muted ? "volumeOff" : "volume"} size="md" color="onPrimary" decorative />
          </View>
        </PressableScale>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "relative",
  },
  frame: {
    width: "100%",
    aspectRatio: VIDEO_ASPECT_RATIO,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  frameFeed: {
    aspectRatio: FEED_VIDEO_ASPECT_RATIO,
    maxHeight: FEED_VIDEO_MAX_HEIGHT,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  poster: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  playCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  pillLarge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  pressArea: {
    width: "100%",
  },
  centerOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  muteCorner: {
    position: "absolute",
    top: 4,
    right: 4,
  },
  retryOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  retry: {
    marginTop: 4,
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

/**
 * Post video block — binds a backend video `PostMedia` to the shared player.
 *
 * - READY + playback URL → HLS player (always 9:16) + play/mute overlay.
 * - PENDING/PROCESSING or a missing display URL → 9:16 processing skeleton.
 * - FAILED → compact error; the owner's screen may pass `onReuploadPress`.
 * - Expired signed playback and player errors surface a manual Retry
 *   (`video-retry-<postId>`); refresh goes through `refreshPostVideo`, never
 *   a local token extension.
 *
 * Stays dumb about navigation: the feed passes `isActive` (viewability);
 * detail screens leave it `true` for single-video autoplay.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { Button, Icon, PressableScale, Text, useTheme } from "@/shared/ui";
import { SharedVideoView } from "@/shared/ui/video/video-view";

import { refreshPostVideo } from "../cache";
import type { PostMedia } from "../model";
import { VIDEO_ASPECT_RATIO, isVideoPlaybackExpired } from "../video";

export type PostVideoProps = {
  postId: string;
  media: PostMedia;
  isActive?: boolean;
  /** Feed cards render full-bleed with no radius. */
  rounded?: boolean;
  /** `true` when the viewer owns the post (re-upload affordance). */
  isOwnUpload?: boolean;
  /** Owner-only re-upload entry point; feature-owned navigation. */
  onReuploadPress?: () => void;
  /** Injected for tests; production refreshes through the canonical cache. */
  refreshVideo?: (postId: string) => Promise<unknown>;
  testID?: string;
};

export function PostVideo({
  postId,
  media,
  isActive = true,
  rounded = true,
  isOwnUpload = false,
  onReuploadPress,
  refreshVideo,
  testID,
}: PostVideoProps) {
  const theme = useTheme();
  const qc = useQueryClient();
  const [userPaused, setUserPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [prevActive, setPrevActive] = useState(isActive);
  const [playerKey, setPlayerKey] = useState(0);
  const [playerFailed, setPlayerFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Render-phase reset (no effect): re-entering view resumes autoplay.
  if (prevActive !== isActive) {
    setPrevActive(isActive);
    if (isActive) {
      setUserPaused(false);
    }
  }

  if (media.kind !== "video") return null;

  const expired = isVideoPlaybackExpired(media);
  const canPlay = media.status === "READY" && media.playbackUrl !== null;
  const processing =
    !canPlay && (media.status === "PENDING" || media.status === "PROCESSING");
  const unavailable = !canPlay && !processing && media.status !== "FAILED";
  const showRetry = canPlay && (playerFailed || expired);
  const shouldPlay = isActive && !userPaused && !playerFailed && !expired;

  async function handleRetry(): Promise<void> {
    if (refreshing) return;
    if (!expired) {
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

  return (
    <View testID={testID ?? `post-video-${postId}`} style={styles.wrap}>
      <SharedVideoView
        key={`${media.playbackUrl}-${playerKey}`}
        uri={media.playbackUrl as string}
        contentType="hls"
        useCaching={false}
        shouldPlay={shouldPlay}
        muted={muted}
        rounded={rounded}
        aspectRatio={VIDEO_ASPECT_RATIO}
        posterUrl={media.thumbnailUrl}
        onError={() => {
          setPlayerFailed(true);
        }}
      />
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
      <View style={styles.overlay} pointerEvents="box-none">
        <PressableScale
          testID={`video-toggle-${postId}`}
          accessibilityRole="button"
          accessibilityLabel={shouldPlay ? "Pause video" : "Play video"}
          onPress={() => {
            setUserPaused((prev) => !prev);
          }}
          style={styles.touch}
        >
          <View style={[styles.pill, { backgroundColor: theme.color.primary }]}>
            <Icon name={shouldPlay ? "pause" : "play"} size="md" color="onPrimary" decorative />
          </View>
        </PressableScale>
        <PressableScale
          testID={`video-mute-${postId}`}
          accessibilityRole="button"
          accessibilityLabel={muted ? "Unmute" : "Mute"}
          onPress={() => {
            setMuted((prev) => !prev);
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
  center: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    padding: 4,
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

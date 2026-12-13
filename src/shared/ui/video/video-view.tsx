/**
 * Dumb video player primitive.
 *
 * Wraps `expo-video` (SDK 57 docs: `useVideoPlayer` + `VideoView` + `useEvent`
 * from `expo`). Knows nothing about Post — F2/F3/detail reuse this.
 * One `useVideoPlayer` per mount; never share instances across `VideoView`s.
 *
 * Backend video is always HLS: callers pass `contentType="hls"` and keep
 * `useCaching` off (HLS caching is unsupported on iOS). Player failures are
 * reported through `onError` so the owner can show a manual Retry — there is
 * no auto-retry and no auto-refresh here.
 * VF5: optional readonly progress bar (`showProgress`) via `timeUpdate` +
 * `sourceLoad` events. The bar is a memo child so per-tick updates never
 * re-render the whole card.
 */

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { VideoView, useVideoPlayer, type VideoPlayer } from "expo-video";

import { logger } from "@/shared/observability/logger";

import { Text } from "../text";
import { useTheme } from "../theme/use-theme";

export type SharedVideoContentType = "auto" | "progressive" | "hls";

export type SharedVideoViewProps = {
  uri: string;
  /** Backend HLS passes `"hls"`; legacy MP4 keeps the default `"auto"`. */
  contentType?: SharedVideoContentType;
  /** Always `false` for backend HLS (unsupported on iOS). */
  useCaching?: boolean;
  shouldPlay: boolean;
  muted?: boolean;
  posterUrl?: string | null;
  /** Default 4:5 for feed (VF1); viewer passes 9:16 explicitly. */
  aspectRatio?: number;
  /** Feed cards render full-bleed with no radius. */
  rounded?: boolean;
  /** VF5: thin readonly progress bar at the bottom (feed). */
  showProgress?: boolean;
  onError?: () => void;
  testID?: string;
};

const VideoProgressBar = memo(function VideoProgressBar({
  player,
}: {
  player: VideoPlayer;
}) {
  const theme = useTheme();
  const { currentTime } = useEvent(player, "timeUpdate", {
    currentTime: 0,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });
  const { duration } = useEvent(player, "sourceLoad", {
    videoSource: null,
    duration: 0,
    availableVideoTracks: [],
    availableSubtitleTracks: [],
    availableAudioTracks: [],
  });
  const ratio =
    typeof duration === "number" && duration > 0
      ? Math.min(1, Math.max(0, currentTime / duration))
      : 0;
  return (
    <View
      style={[styles.progressTrack, { backgroundColor: theme.color.border }]}
      pointerEvents="none"
    >
      <View
        style={[
          styles.progressFill,
          { width: `${ratio * 100}%`, backgroundColor: theme.color.primary },
        ]}
      />
    </View>
  );
});

export function SharedVideoView({
  uri,
  contentType = "auto",
  useCaching = false,
  shouldPlay,
  muted = true,
  posterUrl,
  aspectRatio = 4 / 5,
  rounded = true,
  showProgress = false,
  onError,
  testID,
}: SharedVideoViewProps) {
  const theme = useTheme();
  const [firstFrame, setFirstFrame] = useState(false);

  const source = useMemo(
    () => ({ uri, contentType, useCaching }),
    [uri, contentType, useCaching],
  );
  const player = useVideoPlayer(source, (p) => {
    p.loop = true;
    p.muted = true;
  });

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    // `player` is a native mutable handle (docs-sanctioned: `player.play()`,
    // `player.muted = …`). It is not React state.
    // eslint-disable-next-line react-hooks/immutability
    player.muted = muted;
  }, [player, muted]);

  useEffect(() => {
    if (shouldPlay) {
      player.play();
    } else {
      player.pause();
    }
  }, [player, shouldPlay]);

  useEffect(() => {
    // `timeUpdate` only fires when interval > 0 (docs). Feed sets 0.5s;
    // non-progress surfaces keep 0 (no per-tick work).
    // eslint-disable-next-line react-hooks/immutability
    player.timeUpdateEventInterval = showProgress ? 0.5 : 0;
  }, [player, showProgress]);

  const { status } = useEvent(player, "statusChange", { status: player.status });

  useEffect(() => {
    if (status === "error") {
      logger.warn("[video] playback error", { uri });
      onErrorRef.current?.();
    }
  }, [status, uri]);

  if (status === "error") {
    return (
      <View
        testID={testID}
        style={[
          styles.frame,
          {
            backgroundColor: theme.color.backgroundElement,
            borderRadius: rounded ? theme.radius.md : 0,
            aspectRatio,
          },
        ]}
        accessibilityLabel="Video unavailable"
      >
        <Text variant="small" color="textSecondary">
          Video unavailable
        </Text>
      </View>
    );
  }

  return (
    <View
      testID={testID}
      style={[
        styles.frame,
        {
          backgroundColor: theme.color.backgroundElement,
          borderRadius: rounded ? theme.radius.md : 0,
          aspectRatio,
        },
      ]}
    >
      <VideoView
        player={player}
        style={styles.video}
        nativeControls={false}
        contentFit="cover"
        surfaceType="textureView"
        onFirstFrameRender={() => {
          setFirstFrame(true);
        }}
      />
      {!firstFrame ? (
        <View style={styles.overlay} pointerEvents="none">
          {posterUrl ? (
            <Image
              source={{ uri: posterUrl }}
              style={styles.video}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={200}
            />
          ) : null}
          <View style={styles.spinner}>
            <ActivityIndicator color={theme.color.primary} />
          </View>
        </View>
      ) : null}
      {showProgress ? <VideoProgressBar player={player} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: "100%",
    overflow: "hidden",
  },
  video: {
    width: "100%",
    height: "100%",
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  spinner: {
    position: "absolute",
  },
  progressTrack: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    opacity: 0.9,
  },
  progressFill: {
    height: 2,
  },
});

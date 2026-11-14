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
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useEvent } from "expo";
import { Image } from "expo-image";
import { VideoView, useVideoPlayer } from "expo-video";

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
  /** Default 16:9 keeps legacy posts unchanged; new videos pass w/h. */
  aspectRatio?: number;
  /** Feed cards render full-bleed with no radius. */
  rounded?: boolean;
  onError?: () => void;
  testID?: string;
};

export function SharedVideoView({
  uri,
  contentType = "auto",
  useCaching = false,
  shouldPlay,
  muted = true,
  posterUrl,
  aspectRatio = 16 / 9,
  rounded = true,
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

  const { status } = useEvent(player, "statusChange", { status: player.status });

  useEffect(() => {
    if (status === "error") onErrorRef.current?.();
  }, [status]);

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
              transition={200}
            />
          ) : null}
          <View style={styles.spinner}>
            <ActivityIndicator color={theme.color.primary} />
          </View>
        </View>
      ) : null}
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
});

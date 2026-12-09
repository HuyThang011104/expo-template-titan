import { useVideoPlayer, type VideoThumbnail } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { t } from "@/shared/i18n";
import { IconButton, Text, useTheme } from "@/shared/ui";

import { sourceThumbnailTimes } from "../lib/trim";
import type { VideoDraftSource, VideoDraftTrim } from "../types";
import { Timeline } from "./timeline";

const FRAME_COUNT = 10;

export type TrimPanelProps = {
  source: VideoDraftSource;
  trim: VideoDraftTrim;
  playheadMs: number;
  onTrimChange: (trim: VideoDraftTrim) => void;
  onPlayheadChange: (ms: number) => void;
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
  onClose: () => void;
};

/**
 * E3: trim is a toggled panel inside the Editor hub, not a screen.
 * Thumbnails come from a hidden expo-video player (same pipeline as the old
 * TrimStep); preview + seek live on the Skia composition in `editor-screen`.
 */
export function TrimPanel({
  source,
  trim,
  playheadMs,
  onTrimChange,
  onPlayheadChange,
  onScrubStart,
  onScrubEnd,
  onClose,
}: TrimPanelProps) {
  const theme = useTheme();
  const player = useVideoPlayer(source.path, (instance) => {
    instance.loop = false;
    instance.muted = true;
  });
  const [thumbs, setThumbs] = useState<(VideoThumbnail | null)[]>(
    Array.from({ length: FRAME_COUNT }, () => null),
  );
  const requestRef = useRef(0);

  useEffect(() => {
    const requestId = ++requestRef.current;
    const generate = player.generateThumbnailsAsync;
    if (typeof generate !== "function") return;
    const times = sourceThumbnailTimes(source.durationMs, FRAME_COUNT).map(
      (ms) => ms / 1000,
    );
    void generate
      .call(player, times, { maxWidth: 120, maxHeight: 120 })
      .then((result) => {
        if (requestRef.current === requestId) setThumbs(result);
      })
      .catch(() => {
        if (requestRef.current === requestId) {
          setThumbs(Array.from({ length: FRAME_COUNT }, () => null));
        }
      });
    return () => {
      requestRef.current += 1;
    };
  }, [player, source.durationMs, source.path]);

  return (
    <View
      testID="video-editor-trim-panel"
      style={[
        styles.root,
        {
          backgroundColor: theme.color.surface,
          borderTopColor: theme.color.border,
        },
      ]}
    >
      <View style={styles.header}>
        <Text variant="labelStrong">{t("videoTrim.selectedRange")}</Text>
        <IconButton
          icon="close"
          accessibilityLabel={t("common.close")}
          size="sm"
          onPress={onClose}
          testID="video-editor-trim-close"
        />
      </View>
      <Timeline
        durationMs={source.durationMs}
        trim={trim}
        playheadMs={playheadMs}
        thumbnails={thumbs}
        onTrimChange={onTrimChange}
        onPlayheadChange={onPlayheadChange}
        onScrubStart={onScrubStart}
        onScrubEnd={onScrubEnd}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
});

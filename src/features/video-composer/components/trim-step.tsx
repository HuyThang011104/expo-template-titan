/**
 * Trim step (VC1.5).
 *
 * Loops the preview inside `[trimStartMs, trimEndMs)`, samples 10 source
 * thumbnails for the timeline, lets the user drag handles/window/playhead in
 * 100 ms steps, and picks a cover frame relative to the composition.
 */

import { Image } from "expo-image";
import { VideoView, useVideoPlayer, type VideoThumbnail } from "expo-video";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { t } from "@/shared/i18n";
import { hapticLight } from "@/shared/lib/haptics";
import { Button, Icon, Sheet, Spinner, Text, useTheme } from "@/shared/ui";

import {
  clampPlayhead,
  coverTimeForSourceTime,
  isTrimValid,
  normalizeTrimWindow,
  sourceThumbnailTimes,
  thumbnailTimesForRange,
  trimDurationMs,
} from "../lib/trim";
import { formatClock } from "../lib/format";
import type {
  VideoDraftSource,
  VideoDraftTrim,
} from "../types";
import { Timeline } from "./timeline";

const FRAME_COUNT = 10;

export type TrimStepProps = {
  source: VideoDraftSource;
  trim: VideoDraftTrim;
  coverTimeMs: number;
  /** `true` once the user picks a frame; default is the system frame. */
  coverCustom: boolean;
  onTrimChange: (trim: VideoDraftTrim) => void;
  onCoverChange: (timeMs: number) => void;
  onCoverCustomChange: (custom: boolean) => void;
  onNext: () => void;
  onBack: () => void;
  busy?: boolean;
};

function emptyThumbs(): (VideoThumbnail | null)[] {
  return Array.from({ length: FRAME_COUNT }, () => null);
}

export function TrimStep({
  source,
  trim,
  coverTimeMs,
  coverCustom,
  onTrimChange,
  onCoverChange,
  onCoverCustomChange,
  onNext,
  onBack,
  busy = false,
}: TrimStepProps) {
  const theme = useTheme();
  const chromeColor = theme.name === "dark" ? "textPrimary" : "onPrimary";

  const player = useVideoPlayer(source.path, (instance) => {
    instance.loop = false;
    instance.muted = true;
    instance.currentTime = trim.startMs / 1000;
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [playheadMs, setPlayheadMs] = useState(() =>
    clampPlayhead(trim.startMs, trim),
  );
  const [timelineThumbs, setTimelineThumbs] =
    useState<(VideoThumbnail | null)[]>(emptyThumbs);
  const [coverVisible, setCoverVisible] = useState(false);
  const [coverLoading, setCoverLoading] = useState(false);
  const [coverThumbs, setCoverThumbs] = useState<(VideoThumbnail | null)[]>([]);
  const timelineRequestRef = useRef(0);
  const coverRequestRef = useRef(0);

  useEffect(() => {
    // Native mutable handle (same pattern as SharedVideoView).
    // eslint-disable-next-line react-hooks/immutability
    player.muted = muted;
  }, [muted, player]);

  // Source-wide thumbnails for the timeline; failures leave placeholders.
  useEffect(() => {
    const requestId = ++timelineRequestRef.current;
    const generate = player.generateThumbnailsAsync;
    if (typeof generate !== "function") return;

    const times = sourceThumbnailTimes(source.durationMs, FRAME_COUNT).map(
      (ms) => ms / 1000,
    );
    void generate
      .call(player, times, { maxWidth: 120, maxHeight: 120 })
      .then((thumbs) => {
        if (timelineRequestRef.current === requestId) setTimelineThumbs(thumbs);
      })
      .catch(() => {
        if (timelineRequestRef.current === requestId) {
          setTimelineThumbs(emptyThumbs());
        }
      });

    return () => {
      timelineRequestRef.current += 1;
    };
  }, [player, source.durationMs, source.path]);

  // Loop the preview inside the selected window. Native `currentTime` is
  // polled at 10 Hz so we do not depend on a particular event payload.
  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      const currentMs = player.currentTime * 1000;
      if (currentMs >= trim.endMs) {
        player.currentTime = trim.startMs / 1000;
        setPlayheadMs(trim.startMs);
        return;
      }
      setPlayheadMs(Math.max(trim.startMs, currentMs));
    }, 100);
    return () => clearInterval(interval);
  }, [isPlaying, player, trim.endMs, trim.startMs]);

  const handleTrimChange = useCallback(
    (next: VideoDraftTrim) => {
      const normalized = normalizeTrimWindow(next, source.durationMs);
      const previousDuration = trimDurationMs(trim);
      const nextDuration = trimDurationMs(normalized);
      if (
        (nextDuration === 1_000 && previousDuration !== 1_000) ||
        (nextDuration === 60_000 && previousDuration !== 60_000)
      ) {
        void hapticLight();
      }
      onTrimChange(normalized);

      const clamped = clampPlayhead(playheadMs, normalized);
      if (clamped !== playheadMs) {
        setPlayheadMs(clamped);
        // eslint-disable-next-line react-hooks/immutability
        player.currentTime = clamped / 1000;
      }
    },
    [onTrimChange, playheadMs, player, source.durationMs, trim],
  );

  const handlePlayheadChange = useCallback(
    (ms: number) => {
      const clamped = clampPlayhead(ms, trim);
      setPlayheadMs(clamped);
      // eslint-disable-next-line react-hooks/immutability
      player.currentTime = clamped / 1000;
    },
    [player, trim],
  );

  const handleScrubStart = useCallback(() => {
    if (!isPlaying) return;
    player.pause();
    setIsPlaying(false);
  }, [isPlaying, player]);

  function togglePlay(): void {
    if (isPlaying) {
      player.pause();
      setIsPlaying(false);
      return;
    }
    const restart =
      playheadMs >= trim.endMs - 100 ? trim.startMs : playheadMs;
    // eslint-disable-next-line react-hooks/immutability
    player.currentTime = restart / 1000;
    setPlayheadMs(restart);
    player.play();
    setIsPlaying(true);
  }

  const coverTimes = thumbnailTimesForRange(
    trim.startMs,
    trim.endMs,
    FRAME_COUNT,
  );

  const openCoverSheet = useCallback(async (): Promise<void> => {
    setCoverVisible(true);
    setCoverLoading(true);
    const requestId = ++coverRequestRef.current;
    const generate = player.generateThumbnailsAsync;

    if (typeof generate !== "function") {
      setCoverThumbs([]);
      setCoverLoading(false);
      return;
    }

    try {
      const thumbs = await generate.call(
        player,
        thumbnailTimesForRange(trim.startMs, trim.endMs, FRAME_COUNT).map(
          (ms) => ms / 1000,
        ),
        { maxWidth: 180, maxHeight: 180 },
      );
      if (coverRequestRef.current === requestId) setCoverThumbs(thumbs);
    } catch {
      if (coverRequestRef.current === requestId) setCoverThumbs([]);
    } finally {
      if (coverRequestRef.current === requestId) setCoverLoading(false);
    }
  }, [player, trim.endMs, trim.startMs]);

  const canProceed =
    !busy &&
    source.width > 0 &&
    source.height > 0 &&
    isTrimValid(trim, source.durationMs);
  const elapsedMs = Math.max(0, playheadMs - trim.startMs);

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.topBar}>
        <Pressable
          testID="video-trim-back"
          accessibilityRole="button"
          accessibilityLabel={t("videoTrim.back")}
          onPress={onBack}
          style={styles.iconButton}
        >
          <Icon name="back" size="lg" color={chromeColor} decorative />
        </Pressable>
        <Button
          title={t("videoTrim.next")}
          size="sm"
          disabled={!canProceed}
          onPress={onNext}
          testID="video-trim-next"
        />
      </View>

      <View style={styles.previewWrap}>
        <VideoView
          player={player}
          style={[
            styles.preview,
            {
              backgroundColor: theme.color.overlay,
              borderRadius: theme.radius.md,
            },
          ]}
          nativeControls={false}
          contentFit="cover"
          surfaceType="textureView"
          testID="video-trim-preview"
        />
      </View>

      <View style={styles.controls}>
        <Pressable
          testID="video-play-toggle"
          accessibilityRole="button"
          accessibilityLabel={
            isPlaying ? t("videoTrim.pause") : t("videoTrim.play")
          }
          onPress={togglePlay}
          style={styles.iconButton}
        >
          <Icon
            name={isPlaying ? "pause" : "play"}
            size="lg"
            color={chromeColor}
            decorative
          />
        </Pressable>

        <Pressable
          testID="video-mute-toggle"
          accessibilityRole="button"
          accessibilityLabel={
            muted ? t("videoTrim.unmute") : t("videoTrim.mute")
          }
          onPress={() => setMuted((value) => !value)}
          style={styles.iconButton}
        >
          <Icon
            name={muted ? "volumeOff" : "volume"}
            size="lg"
            color={chromeColor}
            decorative
          />
        </Pressable>
      </View>

      <View style={styles.infoRow}>
        <Button
          title={coverCustom ? t("videoTrim.coverCustom") : t("videoTrim.cover")}
          icon="image"
          variant="secondary"
          size="sm"
          onPress={() => {
            void openCoverSheet();
          }}
          testID="video-cover-button"
        />
        <Text variant="caption" style={styles.clock}>
          {`${formatClock(elapsedMs)} / ${formatClock(trimDurationMs(trim))}`}
        </Text>
      </View>

      <View style={styles.timelineWrap}>
        <Timeline
          durationMs={source.durationMs}
          trim={trim}
          playheadMs={playheadMs}
          thumbnails={timelineThumbs}
          onTrimChange={handleTrimChange}
          onPlayheadChange={handlePlayheadChange}
          onScrubStart={handleScrubStart}
        />
      </View>

      <Sheet
        visible={coverVisible}
        onClose={() => setCoverVisible(false)}
        title={t("videoTrim.coverTitle")}
        testID="video-cover-sheet"
      >
        <Button
          title={t("videoTrim.useSystemCover")}
          variant="ghost"
          size="sm"
          disabled={!coverCustom}
          onPress={() => {
            onCoverCustomChange(false);
            setCoverVisible(false);
          }}
          testID="video-cover-system"
        />
        {coverLoading ? (
          <View style={styles.coverLoading}>
            <Spinner />
            <Text variant="caption" color="textSecondary">
              {t("videoTrim.loadingFrames")}
            </Text>
          </View>
        ) : (
          <View style={styles.coverGrid} testID="video-cover-grid">
            {coverTimes.map((sourceTimeMs, index) => {
              const relativeMs = coverTimeForSourceTime(sourceTimeMs, trim);
              const selected = Math.abs(coverTimeMs - relativeMs) < 100;
              const thumbnail = coverThumbs[index];
              return (
                <Pressable
                  key={index}
                  testID={`video-cover-frame-${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${t("videoTrim.coverFrame")} ${index + 1}`}
                  onPress={() => {
                    onCoverChange(relativeMs);
                    setCoverVisible(false);
                  }}
                  style={[
                    styles.coverFrame,
                    {
                      borderColor: selected
                        ? theme.color.primary
                        : theme.color.border,
                    },
                  ]}
                >
                  {thumbnail ? (
                    <Image
                      source={thumbnail}
                      style={styles.coverImage}
                      contentFit="cover"
                    />
                  ) : (
                    <View
                      style={[
                        styles.coverImage,
                        { backgroundColor: theme.color.surfaceMuted },
                      ]}
                    />
                  )}
                </Pressable>
              );
            })}
          </View>
        )}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "black",
    paddingHorizontal: 16,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  previewWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
  },
  preview: {
    width: "100%",
    aspectRatio: 9 / 16,
    maxHeight: "100%",
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 32,
    paddingVertical: 8,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  clock: {
    color: "white",
    fontVariant: ["tabular-nums"],
  },
  timelineWrap: {
    paddingBottom: 16,
  },
  coverLoading: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 24,
  },
  coverGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  coverFrame: {
    width: "18%",
    aspectRatio: 9 / 16,
    borderWidth: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  coverImage: {
    width: "100%",
    height: "100%",
  },
});

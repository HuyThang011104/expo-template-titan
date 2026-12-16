/**
 * E4 cover sheet (plan `schedule/video-editor-hub-plan.md`).
 *
 * The only place a custom cover is picked. Ten frames sampled inside the
 * trim window; tapping a frame selects it (border + check) and closes the
 * sheet. "Use system frame" clears the custom flag. Selecting never blocks
 * Post — Publish reads the same `draft.cover`.
 */

import { Image } from "expo-image";
import { useVideoPlayer, type VideoThumbnail } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { t } from "@/shared/i18n";
import { hapticLight } from "@/shared/lib/haptics";
import {
  Button,
  Icon,
  PressableScale,
  Sheet,
  Spinner,
  Text,
  useTheme,
} from "@/shared/ui";

import {
  coverTimeForSourceTime,
  thumbnailTimesForRange,
} from "../lib/trim";
import type { VideoDraftSource, VideoDraftTrim } from "../types";

export const COVER_FRAME_COUNT = 10;

export type CoverSheetProps = {
  visible: boolean;
  onClose: () => void;
  source: VideoDraftSource;
  trim: VideoDraftTrim;
  coverTimeMs: number;
  coverCustom: boolean;
  onSelect: (timeMs: number) => void;
  onUseSystem: () => void;
};

function emptyThumbs(): (VideoThumbnail | null)[] {
  return Array.from({ length: COVER_FRAME_COUNT }, () => null);
}

export function CoverSheet({
  visible,
  onClose,
  source,
  trim,
  coverTimeMs,
  coverCustom,
  onSelect,
  onUseSystem,
}: CoverSheetProps) {
  const theme = useTheme();
  const player = useVideoPlayer(source.path, (instance) => {
    instance.loop = false;
    instance.muted = true;
  });
  const [thumbs, setThumbs] = useState<(VideoThumbnail | null)[]>(
    emptyThumbs,
  );
  const [loading, setLoading] = useState(false);
  const requestRef = useRef(0);

  // Thumbnails are sampled inside the trim window only when the sheet is
  // open; stale-request guard keeps a slow generate from overwriting a
  // newer trim. State updates live in promise continuations (same pipeline
  // as TrimPanel) so no synchronous setState happens in the effect body.
  useEffect(() => {
    if (!visible) return;
    const requestId = ++requestRef.current;
    const generate = player.generateThumbnailsAsync;
    if (typeof generate !== "function") return;
    const times = thumbnailTimesForRange(
      trim.startMs,
      trim.endMs,
      COVER_FRAME_COUNT,
    ).map((ms) => ms / 1000);
    void Promise.resolve()
      .then(() => {
        if (requestRef.current === requestId) {
          setThumbs(emptyThumbs());
          setLoading(true);
        }
        return generate.call(player, times, {
          maxWidth: 180,
          maxHeight: 180,
        });
      })
      .then((result) => {
        if (requestRef.current === requestId) {
          setThumbs(result.length > 0 ? result : emptyThumbs());
          setLoading(false);
        }
      })
      .catch(() => {
        if (requestRef.current === requestId) {
          setThumbs(emptyThumbs());
          setLoading(false);
        }
      });
    return () => {
      requestRef.current += 1;
    };
  }, [player, source.path, trim.endMs, trim.startMs, visible]);

  const coverTimes = thumbnailTimesForRange(
    trim.startMs,
    trim.endMs,
    COVER_FRAME_COUNT,
  );

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("videoTrim.coverTitle")}
      testID="video-cover-sheet"
    >
      <View style={{ gap: theme.space[3] }}>
        <Button
          title={t("videoTrim.useSystemCover")}
          variant="ghost"
          size="sm"
          disabled={!coverCustom}
          onPress={() => {
            void hapticLight();
            onUseSystem();
            onClose();
          }}
          testID="video-cover-system"
        />
        {loading ? (
          <View style={styles.loading}>
            <Spinner />
            <Text variant="caption" color="textSecondary">
              {t("videoTrim.loadingFrames")}
            </Text>
          </View>
        ) : (
          <View style={styles.grid} testID="video-cover-grid">
            {coverTimes.map((sourceTimeMs, index) => {
              const relativeMs = coverTimeForSourceTime(sourceTimeMs, trim);
              const selected =
                coverCustom && Math.abs(coverTimeMs - relativeMs) < 100;
              const thumbnail = thumbs[index] ?? null;
              return (
                <PressableScale
                  key={index}
                  testID={`video-cover-frame-${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${t("videoTrim.coverFrame")} ${index + 1}`}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    void hapticLight();
                    onSelect(relativeMs);
                    onClose();
                  }}
                  style={[
                    styles.frame,
                    {
                      borderColor: selected
                        ? theme.color.primary
                        : theme.color.border,
                      borderRadius: theme.radius.sm,
                    },
                  ]}
                >
                  {thumbnail ? (
                    <Image
                      source={thumbnail}
                      style={[
                        styles.image,
                        source.mirror
                          ? { transform: [{ scaleX: -1 }] }
                          : undefined,
                      ]}
                      contentFit="cover"
                    />
                  ) : (
                    <View
                      style={[
                        styles.image,
                        { backgroundColor: theme.color.surfaceMuted },
                      ]}
                    />
                  )}
                  {selected ? (
                    <View
                      testID={`video-cover-frame-${index}-selected`}
                      style={[
                        styles.check,
                        {
                          backgroundColor: theme.color.primary,
                          borderRadius: theme.radius.full,
                        },
                      ]}
                    >
                      <Icon name="check" size="sm" color="onPrimary" decorative />
                    </View>
                  ) : null}
                </PressableScale>
              );
            })}
          </View>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  loading: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 24,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  frame: {
    width: "18%",
    aspectRatio: 9 / 16,
    borderWidth: 2,
    overflow: "hidden",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  check: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});

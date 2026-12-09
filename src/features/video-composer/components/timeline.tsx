/**
 * Trim timeline (E2 rewrite).
 * Thumbnails + window + two handles + playhead. Math stays in `lib/trim`
 * (100 ms step, 1 s / 60 s clamps). Gestures run on the UI runtime via
 * `react-native-gesture-handler`; only snapped 100 ms steps cross to JS,
 * so a 60 fps drag issues at most ~10 JS commits per second.
 */

import { Image } from "expo-image";
import type { VideoThumbnail } from "expo-video";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS, useSharedValue } from "react-native-reanimated";

import { t } from "@/shared/i18n";
import { Text, useTheme } from "@/shared/ui";

import { formatClock } from "../lib/format";
import {
  clampPlayhead,
  setTrimEnd,
  setTrimStart,
  shiftTrimWindow,
  snapToStep,
  trimDurationMs,
} from "../lib/trim";
import type { VideoDraftTrim } from "../types";

const THUMB_COUNT = 10;
const HANDLE_WIDTH = 22;
const PLAYHEAD_WIDTH = 16;

function snap100(ms: number): number {
  "worklet";
  return Math.round(ms / 100) * 100;
}

/**
 * E1: functional media colors for handles/playhead on thumbnails.
 * White stays readable on video thumbs in both themes.
 */
const MEDIA_FOREGROUND = "white";
const MEDIA_SCRIM = "black";

export type TimelineProps = {
  durationMs: number;
  trim: VideoDraftTrim;
  playheadMs: number;
  thumbnails: (VideoThumbnail | null)[];
  onTrimChange: (next: VideoDraftTrim) => void;
  onPlayheadChange: (ms: number) => void;
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
};

export function Timeline({
  durationMs,
  trim,
  playheadMs,
  thumbnails,
  onTrimChange,
  onPlayheadChange,
  onScrubStart,
  onScrubEnd,
}: TimelineProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);

  // UI-thread mirrors. Synced from JS with .set() (compiler-safe);
  // read/written with .value only inside worklets.
  const widthSV = useSharedValue(0);
  const durationSV = useSharedValue(durationMs);
  const grantStartSV = useSharedValue(trim.startMs);
  const grantEndSV = useSharedValue(trim.endMs);
  const grantPlayheadSV = useSharedValue(playheadMs);
  const lastSentSV = useSharedValue(0);

  useEffect(() => {
    widthSV.set(width);
  }, [width, widthSV]);
  useEffect(() => {
    durationSV.set(durationMs);
  }, [durationMs, durationSV]);

  const notifyScrubStart = useCallback(() => {
    grantStartSV.set(trim.startMs);
    grantEndSV.set(trim.endMs);
    grantPlayheadSV.set(playheadMs);
    lastSentSV.set(0);
    onScrubStart?.();
  }, [
    grantEndSV,
    grantPlayheadSV,
    grantStartSV,
    lastSentSV,
    onScrubStart,
    playheadMs,
    trim.endMs,
    trim.startMs,
  ]);

  const notifyScrubEnd = useCallback(() => {
    onScrubEnd?.();
  }, [onScrubEnd]);

  const handleStartUpdate = useCallback(
    (snappedAbsMs: number) => {
      onTrimChange(setTrimStart(trim, snappedAbsMs, durationMs));
    },
    [durationMs, onTrimChange, trim],
  );

  const handleEndUpdate = useCallback(
    (snappedAbsMs: number) => {
      onTrimChange(setTrimEnd(trim, snappedAbsMs, durationMs));
    },
    [durationMs, onTrimChange, trim],
  );

  const handleBodyUpdate = useCallback(
    (snappedStartMs: number) => {
      // Re-derive the window from the grant start so the drag stays absolute
      // (no accumulation error across re-renders mid-gesture).
      const grant = { startMs: grantStartSV.get(), endMs: grantEndSV.get() };
      const delta = snappedStartMs - grant.startMs;
      onTrimChange(shiftTrimWindow(grant, delta, durationMs));
    },
    [durationMs, grantEndSV, grantStartSV, onTrimChange],
  );

  const handlePlayheadUpdate = useCallback(
    (snappedAbsMs: number) => {
      onPlayheadChange(snapToStep(clampPlayhead(snappedAbsMs, trim)));
    },
    [onPlayheadChange, trim],
  );

  const startGesture = Gesture.Pan()
    .hitSlop({ left: 11, right: 11 })
    .onBegin(() => {
      "worklet";
      lastSentSV.set(grantStartSV.get());
      runOnJS(notifyScrubStart)();
    })
    .onUpdate((event) => {
      "worklet";
      const w = widthSV.get();
      if (w <= 0) return;
      const delta = (event.translationX / w) * durationSV.get();
      const snapped = snap100(grantStartSV.get() + delta);
      if (snapped !== lastSentSV.get()) {
        lastSentSV.set(snapped);
        runOnJS(handleStartUpdate)(snapped);
      }
    })
    .onEnd(() => {
      "worklet";
      runOnJS(notifyScrubEnd)();
    })
    .onFinalize(() => {});

  const endGesture = Gesture.Pan()
    .hitSlop({ left: 11, right: 11 })
    .onBegin(() => {
      "worklet";
      lastSentSV.set(grantEndSV.get());
      runOnJS(notifyScrubStart)();
    })
    .onUpdate((event) => {
      "worklet";
      const w = widthSV.get();
      if (w <= 0) return;
      const delta = (event.translationX / w) * durationSV.get();
      const snapped = snap100(grantEndSV.get() + delta);
      if (snapped !== lastSentSV.get()) {
        lastSentSV.set(snapped);
        runOnJS(handleEndUpdate)(snapped);
      }
    })
    .onEnd(() => {
      "worklet";
      runOnJS(notifyScrubEnd)();
    })
    .onFinalize(() => {});

  const bodyGesture = Gesture.Pan()
    .onBegin(() => {
      "worklet";
      lastSentSV.set(grantStartSV.get());
      runOnJS(notifyScrubStart)();
    })
    .onUpdate((event) => {
      "worklet";
      const w = widthSV.get();
      if (w <= 0) return;
      const delta = (event.translationX / w) * durationSV.get();
      const snapped = snap100(grantStartSV.get() + delta);
      if (snapped !== lastSentSV.get()) {
        lastSentSV.set(snapped);
        runOnJS(handleBodyUpdate)(snapped);
      }
    })
    .onEnd(() => {
      "worklet";
      runOnJS(notifyScrubEnd)();
    })
    .onFinalize(() => {});

  const playheadGesture = Gesture.Pan()
    .hitSlop({ left: 8, right: 8 })
    .onBegin(() => {
      "worklet";
      lastSentSV.set(grantPlayheadSV.get());
      runOnJS(notifyScrubStart)();
    })
    .onUpdate((event) => {
      "worklet";
      const w = widthSV.get();
      if (w <= 0) return;
      const delta = (event.translationX / w) * durationSV.get();
      const snapped = snap100(grantPlayheadSV.get() + delta);
      if (snapped !== lastSentSV.get()) {
        lastSentSV.set(snapped);
        runOnJS(handlePlayheadUpdate)(snapped);
      }
    })
    .onEnd(() => {
      "worklet";
      runOnJS(notifyScrubEnd)();
    })
    .onFinalize(() => {});

  const xFor = (ms: number): number => {
    if (width <= 0 || durationMs <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, ms / durationMs));
    return ratio * width;
  };

  const startX = xFor(trim.startMs);
  const endX = xFor(trim.endMs);
  const playheadX = xFor(playheadMs);

  const clampLeft = (left: number, itemWidth: number): number =>
    Math.min(Math.max(0, left), Math.max(0, width - itemWidth));

  const adjustableActions = [
    { name: "increment", label: t("videoTrim.increase") },
    { name: "decrement", label: t("videoTrim.decrease") },
  ];

  const windowMs = trimDurationMs(trim);

  return (
    <View testID="video-editor-timeline-wrap">
      <View
        testID="video-editor-timeline-readout"
        style={styles.readout}
        accessibilityRole="text"
        accessibilityLabel={`${formatClock(trim.startMs)} to ${formatClock(trim.endMs)}, duration ${formatClock(windowMs)}`}
      >
        <Text
          variant="caption"
          color="textSecondary"
          style={styles.mono}
          testID="video-editor-trim-start-readout"
        >
          {formatClock(trim.startMs)}
        </Text>
        <Text variant="caption" color="textTertiary" testID="video-editor-trim-duration-readout">
          {`${formatClock(windowMs)} selected`}
        </Text>
        <Text
          variant="caption"
          color="textSecondary"
          style={styles.mono}
          testID="video-editor-trim-end-readout"
        >
          {formatClock(trim.endMs)}
        </Text>
      </View>
      <View
        testID="video-editor-timeline"
        style={[
          styles.host,
          {
            backgroundColor: theme.color.surfaceMuted,
            borderRadius: theme.radius.md,
          },
        ]}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        <View style={styles.thumbs}>
          {Array.from({ length: THUMB_COUNT }, (_, index) => {
            const thumbnail = thumbnails[index];
            return thumbnail ? (
              <Image
                key={index}
                source={thumbnail}
                style={styles.thumb}
                contentFit="cover"
              />
            ) : (
              <View
                key={index}
                style={[
                  styles.thumb,
                  { backgroundColor: theme.color.surfaceSunken },
                ]}
              />
            );
          })}
        </View>

        <View
          pointerEvents="none"
          style={[styles.dim, { left: 0, width: startX }]}
        />
        <View
          pointerEvents="none"
          style={[styles.dim, { left: endX, right: 0 }]}
        />

        <GestureDetector gesture={bodyGesture}>
          <View
            testID="video-editor-trim-window"
            accessibilityRole="adjustable"
            accessibilityLabel={t("videoTrim.selectedRange")}
            accessibilityValue={{
              min: 0,
              max: durationMs,
              now: Math.round((trim.startMs + trim.endMs) / 2),
            }}
            style={[
              styles.selection,
              {
                left: startX,
                width: Math.max(1, endX - startX),
                borderColor: theme.color.primary,
              },
            ]}
          />
        </GestureDetector>

        <GestureDetector gesture={startGesture}>
          <View
            testID="video-editor-trim-handle-start"
            accessibilityRole="adjustable"
            accessibilityLabel={t("videoTrim.trimStart")}
            accessibilityValue={{ min: 0, max: durationMs, now: trim.startMs }}
            accessibilityActions={adjustableActions}
            onAccessibilityAction={(event) => {
              const delta = event.nativeEvent.actionName === "increment" ? 100 : -100;
              onTrimChange(setTrimStart(trim, trim.startMs + delta, durationMs));
            }}
            hitSlop={{ left: 11, right: 11 }}
            style={[
              styles.handle,
              {
                left: clampLeft(startX - HANDLE_WIDTH / 2, HANDLE_WIDTH),
                backgroundColor: theme.color.primary,
              },
            ]}
          >
            <View style={styles.grip} />
          </View>
        </GestureDetector>

        <GestureDetector gesture={endGesture}>
          <View
            testID="video-editor-trim-handle-end"
            accessibilityRole="adjustable"
            accessibilityLabel={t("videoTrim.trimEnd")}
            accessibilityValue={{ min: 0, max: durationMs, now: trim.endMs }}
            accessibilityActions={adjustableActions}
            onAccessibilityAction={(event) => {
              const delta = event.nativeEvent.actionName === "increment" ? 100 : -100;
              onTrimChange(setTrimEnd(trim, trim.endMs + delta, durationMs));
            }}
            hitSlop={{ left: 11, right: 11 }}
            style={[
              styles.handle,
              {
                left: clampLeft(endX - HANDLE_WIDTH / 2, HANDLE_WIDTH),
                backgroundColor: theme.color.primary,
              },
            ]}
          >
            <View style={styles.grip} />
          </View>
        </GestureDetector>

        <GestureDetector gesture={playheadGesture}>
          <View
            testID="video-editor-playhead"
            accessibilityRole="adjustable"
            accessibilityLabel={t("videoTrim.playhead")}
            accessibilityValue={{ min: 0, max: durationMs, now: playheadMs }}
            accessibilityActions={adjustableActions}
            onAccessibilityAction={(event) => {
              const delta = event.nativeEvent.actionName === "increment" ? 100 : -100;
              onPlayheadChange(
                snapToStep(clampPlayhead(playheadMs + delta, trim)),
              );
            }}
            hitSlop={{ left: 8, right: 8 }}
            style={[
              styles.playhead,
              {
                left: clampLeft(playheadX - PLAYHEAD_WIDTH / 2, PLAYHEAD_WIDTH),
                backgroundColor: MEDIA_FOREGROUND,
              },
            ]}
          />
        </GestureDetector>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 6,
  },
  mono: {
    fontVariant: ["tabular-nums"],
  },
  host: {
    height: 72,
    overflow: "hidden",
    width: "100%",
  },
  thumbs: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: "row",
  },
  thumb: {
    flex: 1,
    height: "100%",
  },
  dim: {
    position: "absolute",
    top: 0,
    bottom: 0,
    backgroundColor: MEDIA_SCRIM,
    opacity: 0.55,
  },
  selection: {
    position: "absolute",
    top: 0,
    bottom: 0,
    borderWidth: 2,
  },
  handle: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: HANDLE_WIDTH,
    alignItems: "center",
    justifyContent: "center",
  },
  grip: {
    width: 3,
    height: 24,
    borderRadius: 2,
    backgroundColor: MEDIA_FOREGROUND,
  },
  playhead: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: PLAYHEAD_WIDTH,
    alignItems: "center",
    opacity: 0.9,
  },
});


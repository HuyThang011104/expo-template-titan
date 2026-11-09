/**
 * Trim timeline (VC1.5). Renders source thumbnails, the selected window, two
 * drag handles, a movable window body, and the playhead. All math is delegated
 * to `lib/trim` so the 100 ms step and 1 s / 60 s clamps are shared.
 */

import { Image } from "expo-image";
import type { VideoThumbnail } from "expo-video";
import { useEffect, useRef, useState } from "react";
import {
  PanResponder,
  StyleSheet,
  View,
  type PanResponderInstance,
} from "react-native";

import { t } from "@/shared/i18n";
import { useTheme } from "@/shared/ui";

import {
  clampPlayhead,
  setTrimEnd,
  setTrimStart,
  shiftTrimWindow,
  snapToStep,
} from "../lib/trim";
import type { VideoDraftTrim } from "../types";

const THUMB_COUNT = 10;
const HANDLE_WIDTH = 22;
const PLAYHEAD_WIDTH = 16;

type Latest = {
  durationMs: number;
  trim: VideoDraftTrim;
  playheadMs: number;
  width: number;
  onTrimChange: (next: VideoDraftTrim) => void;
  onPlayheadChange: (ms: number) => void;
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
};

type Responders = {
  start: PanResponderInstance;
  end: PanResponderInstance;
  body: PanResponderInstance;
  playhead: PanResponderInstance;
};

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
  const [responders, setResponders] = useState<Responders | null>(null);

  const latestRef = useRef<Latest>({
    durationMs,
    trim,
    playheadMs,
    width,
    onTrimChange,
    onPlayheadChange,
    onScrubStart,
    onScrubEnd,
  });
  useEffect(() => {
    latestRef.current = {
      durationMs,
      trim,
      playheadMs,
      width,
      onTrimChange,
      onPlayheadChange,
      onScrubStart,
      onScrubEnd,
    };
  }, [
    durationMs,
    onPlayheadChange,
    onScrubEnd,
    onScrubStart,
    onTrimChange,
    playheadMs,
    trim,
    width,
  ]);

  const grantRef = useRef({ trim, playheadMs });

  // PanResponder callbacks read live values from refs. Build them once in an
  // effect so render never touches refs (`react-hooks/refs`); the timeout keeps
  // the effect free of synchronous state updates.
  useEffect(() => {
    const onGrant = (): void => {
      grantRef.current = {
        trim: latestRef.current.trim,
        playheadMs: latestRef.current.playheadMs,
      };
      latestRef.current.onScrubStart?.();
    };
    const onRelease = (): void => {
      latestRef.current.onScrubEnd?.();
    };
    const make = (
      move: (
        state: Latest,
        delta: number,
        grant: { trim: VideoDraftTrim; playheadMs: number },
      ) => void,
    ): PanResponderInstance =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: onGrant,
        onPanResponderMove: (_event, gesture) => {
          const state = latestRef.current;
          const delta =
            state.width > 0
              ? (gesture.dx / state.width) * state.durationMs
              : 0;
          move(state, delta, grantRef.current);
        },
        onPanResponderRelease: onRelease,
        onPanResponderTerminate: onRelease,
      });

    const timer = setTimeout(() => {
      setResponders({
        start: make((state, delta, grant) =>
          state.onTrimChange(
            setTrimStart(
              state.trim,
              grant.trim.startMs + delta,
              state.durationMs,
            ),
          ),
        ),
        end: make((state, delta, grant) =>
          state.onTrimChange(
            setTrimEnd(
              state.trim,
              grant.trim.endMs + delta,
              state.durationMs,
            ),
          ),
        ),
        body: make((state, delta, grant) =>
          state.onTrimChange(
            shiftTrimWindow(grant.trim, delta, state.durationMs),
          ),
        ),
        playhead: make((state, delta, grant) =>
          state.onPlayheadChange(
            snapToStep(
              clampPlayhead(grant.playheadMs + delta, state.trim),
            ),
          ),
        ),
      });
    }, 0);

    return () => clearTimeout(timer);
  }, []);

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

  return (
    <View
      testID="video-timeline"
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

      <View
        {...(responders?.body.panHandlers ?? {})}
        testID="video-trim-window"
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

      <View
        {...(responders?.start.panHandlers ?? {})}
        testID="video-trim-handle-start"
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

      <View
        {...(responders?.end.panHandlers ?? {})}
        testID="video-trim-handle-end"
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

      <View
        {...(responders?.playhead.panHandlers ?? {})}
        testID="video-playhead"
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
            backgroundColor: "white",
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: "black",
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
    backgroundColor: "white",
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

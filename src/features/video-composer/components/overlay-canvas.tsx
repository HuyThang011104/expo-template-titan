/**
 * 9:16 preview stage + overlay gestures (VC2.2, spec §4.5/§5).
 *
 * The Skia canvas draws the engine frame through the shared draw function.
 * Gestures update a SharedValue so the preview redraws at vsync; only the
 * gesture end commits into the draft. Selection is rendered as an RN view so
 * it never reaches the exported MP4.
 */

import { Canvas, Image } from "react-native-skia";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
  runOnJS,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import {
  useVideoComposition,
  type FrameDrawer,
  type VideoComposition,
} from "react-native-skia-webgpu-video";
import { useEffect, useState } from "react";
import type { SharedValue } from "react-native-reanimated";

import { t } from "@/shared/i18n";
import { Icon, PressableScale, useTheme } from "@/shared/ui";

import type {
  VideoDraftOverlays,
  VideoFit,
  VideoStickerOverlay,
  VideoTextOverlay,
} from "../types";
import {
  clamp01,
  clampOverlayScale,
  estimateTextBounds,
  patchOverlayTransform,
  stickerBounds,
  topmostOverlayAt,
} from "../lib/overlay-renderer";

type GestureOrigin = {
  id: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
};

export type OverlayCanvasProps = {
  composition: VideoComposition | null;
  drawFrame: FrameDrawer;
  width: number;
  height: number;
  fit: VideoFit;
  liveOverlays: SharedValue<VideoDraftOverlays>;
  selected: VideoTextOverlay | VideoStickerOverlay | null;
  /** Screen-reader description: duration + overlay count (spec §15.1). */
  accessibilityLabel?: string;
  onSelect: (id: string | null) => void;
  onCommit: () => void;
  onEditText: (id: string) => void;
  /** E3: hub seeks the Skia preview from the trim panel. Optional for compat. */
  onPlayer?: (player: { seekTo: (time: number) => void } | null) => void;
  testID?: string;
};

export function OverlayCanvas({
  composition,
  drawFrame,
  width,
  height,
  fit,
  liveOverlays,
  selected,
  accessibilityLabel,
  onSelect,
  onCommit,
  onEditText,
  onPlayer,
  testID,
}: OverlayCanvasProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const [isPlaying, setIsPlaying] = useState(!reduceMotion);
  const gestureStart = useSharedValue<GestureOrigin | null>(null);
  const dirty = useSharedValue(false);

  const { currentFrame, player } = useVideoComposition({
    composition,
    drawFrame,
    width,
    height,
    autoPlay: !reduceMotion,
    isLooping: true,
    drawWhenPaused: [liveOverlays as unknown as SharedValue<unknown>],
  });

  useEffect(() => {
    onPlayer?.(player ?? null);
  }, [onPlayer, player]);

  const beginGesture = (
    pointX: number,
    pointY: number,
  ): void => {
    "worklet";
    if (gestureStart.value) return;
    const hit = topmostOverlayAt(
      liveOverlays.value,
      pointX,
      pointY,
      width,
      height,
    );
    if (!hit) return;
    gestureStart.value = {
      id: hit.id,
      x: hit.x,
      y: hit.y,
      scale: hit.scale,
      rotation: hit.rotation,
    };
  };

  const finishGesture = (): void => {
    "worklet";
    const start = gestureStart.value;
    if (!dirty.value) {
      if (start) runOnJS(onSelect)(start.id);
      return;
    }
    dirty.value = false;
    if (start) runOnJS(onSelect)(start.id);
    runOnJS(onCommit)();
  };

  const pan = Gesture.Pan()
    .minDistance(2)
    .onBegin((event) => {
      beginGesture(event.x, event.y);
    })
    .onUpdate((event) => {
      const start = gestureStart.value;
      if (!start) return;
      // eslint-disable-next-line react-hooks/immutability -- SharedValue prop is written from the UI-thread gesture.
      liveOverlays.value = patchOverlayTransform(liveOverlays.value, start.id, {
        x: clamp01(start.x + event.translationX / width),
        y: clamp01(start.y + event.translationY / height),
      });
      dirty.value = true;
    })
    .onEnd(() => {
      finishGesture();
    })
    .onFinalize(() => {
      gestureStart.value = null;
    });

  const pinch = Gesture.Pinch()
    .onBegin((event) => {
      beginGesture(event.focalX, event.focalY);
    })
    .onUpdate((event) => {
      const start = gestureStart.value;
      if (!start) return;
      // eslint-disable-next-line react-hooks/immutability -- SharedValue prop is written from the UI-thread gesture.
      liveOverlays.value = patchOverlayTransform(liveOverlays.value, start.id, {
        scale: clampOverlayScale(start.scale * event.scale),
      });
      dirty.value = true;
    })
    .onEnd(() => {
      finishGesture();
    });

  const rotation = Gesture.Rotation()
    .onBegin((event) => {
      beginGesture(event.anchorX, event.anchorY);
    })
    .onUpdate((event) => {
      const start = gestureStart.value;
      if (!start) return;
      // eslint-disable-next-line react-hooks/immutability -- SharedValue prop is written from the UI-thread gesture.
      liveOverlays.value = patchOverlayTransform(liveOverlays.value, start.id, {
        rotation: start.rotation + (event.rotation * 180) / Math.PI,
      });
      dirty.value = true;
    })
    .onEnd(() => {
      finishGesture();
    });

  const singleTap = Gesture.Tap()
    .maxDistance(8)
    .onEnd((event, success) => {
      if (!success) return;
      const hit = topmostOverlayAt(
        liveOverlays.value,
        event.x,
        event.y,
        width,
        height,
      );
      runOnJS(onSelect)(hit ? hit.id : null);
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDistance(10)
    .onEnd((event, success) => {
      if (!success) return;
      const hit = topmostOverlayAt(
        liveOverlays.value,
        event.x,
        event.y,
        width,
        height,
      );
      if (hit && hit.kind === "text") runOnJS(onEditText)(hit.id);
    });

  const gesture = Gesture.Simultaneous(
    pan,
    pinch,
    rotation,
    Gesture.Exclusive(doubleTap, singleTap),
  );

  const bounds = selected
    ? selected.kind === "text"
      ? estimateTextBounds(selected, width, height)
      : stickerBounds(selected, width, height)
    : null;

  const togglePlayback = (): void => {
    if (!player) return;
    if (isPlaying) {
      player.pause();
      setIsPlaying(false);
      return;
    }
    player.play();
    setIsPlaying(true);
  };

  return (
    <View style={styles.root} testID={testID ?? "video-stage"}>
      <View
        style={{ width, height }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
      >
        <Canvas style={{ width, height }}>
          <Image image={currentFrame} x={0} y={0} width={width} height={height} />
        </Canvas>
        <GestureDetector gesture={gesture}>
          <View style={StyleSheet.absoluteFill} />
        </GestureDetector>

        {bounds ? (
          <View
            pointerEvents="none"
            testID="video-selection-box"
            style={[
              styles.selection,
              {
                borderColor: theme.color.primary,
                left: bounds.centerX - bounds.halfWidth,
                top: bounds.centerY - bounds.halfHeight,
                width: bounds.halfWidth * 2,
                height: bounds.halfHeight * 2,
                transform: [
                  { rotate: `${bounds.rotation}deg` },
                  { scale: bounds.scale },
                ],
              },
            ]}
          />
        ) : null}
      </View>

      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={
          isPlaying ? t("videoTrim.pause") : t("videoTrim.play")
        }
        onPress={togglePlayback}
        testID="video-editor-play"
        style={[
          styles.playButton,
          {
            backgroundColor: theme.color.overlay,
            borderRadius: theme.radius.full,
          },
        ]}
      >
        <Icon
          name={isPlaying ? "pause" : "play"}
          color="textInverse"
          decorative
        />
      </PressableScale>

      {fit === "contain" ? (
        <View pointerEvents="none" style={styles.fitBadge}>
          <View
            style={{
              backgroundColor: theme.color.overlay,
              borderRadius: theme.radius.sm,
              paddingHorizontal: theme.space[2],
              paddingVertical: theme.space[1],
            }}
          >
            <Icon name="crop" size="sm" color="textInverse" decorative />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: "center",
    gap: 8,
  },
  selection: {
    position: "absolute",
    borderWidth: 2,
  },
  playButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  fitBadge: {
    position: "absolute",
    top: 8,
    right: 8,
  },
});







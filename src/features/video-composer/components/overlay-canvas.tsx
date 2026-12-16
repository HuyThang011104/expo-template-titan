/**
 * 9:16 preview stage + overlay gestures (P1 TikTok-lite).
 *
 * The Skia canvas draws the engine frame through the shared draw function.
 * Gestures update a SharedValue so the preview redraws at vsync; only the
 * gesture end commits into the draft. Selection is rendered as an RN view so
 * it never reaches the exported MP4. Single player only: trim UI (and its
 * seek bridge) was removed in P0 to stop dual-decoder lag on Android.
 *
 * P1: selection boxes use real Skia paragraph metrics (no more heuristic
 * mismatch), and dragging a layer to the bottom trash deletes it TikTok-style.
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
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SharedValue } from "react-native-reanimated";

import { t } from "@/shared/i18n";
import { hapticLight } from "@/shared/lib/haptics";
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
  patchOverlayTransform,
  stickerBounds,
  textSelectionBounds,
  topmostOverlayAtWithMetrics,
  type OverlayDrawResources,
  type TextLayerMetrics,
} from "../lib/overlay-renderer";

type GestureOrigin = {
  id: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
};

/** Bottom drop zone height for drag-to-trash (TikTok-style one-hand delete). */
const TRASH_ZONE_HEIGHT = 140;

export type OverlayCanvasProps = {
  composition: VideoComposition | null;
  drawFrame: FrameDrawer;
  width: number;
  height: number;
  fit: VideoFit;
  liveOverlays: SharedValue<VideoDraftOverlays>;
  /** P1: real paragraph metrics so the RN box matches Skia output. */
  resources: OverlayDrawResources | null;
  selected: VideoTextOverlay | VideoStickerOverlay | null;
  /** Screen-reader description: duration + overlay count (spec §15.1). */
  accessibilityLabel?: string;
  onSelect: (id: string | null) => void;
  onCommit: () => void;
  onEditText: (id: string) => void;
  /** P1 TikTok-lite: drag a layer to the bottom trash to delete it. */
  onDelete: (id: string) => void;
  testID?: string;
};

export function OverlayCanvas({
  composition,
  drawFrame,
  width,
  height,
  fit,
  liveOverlays,
  resources,
  selected,
  accessibilityLabel,
  onSelect,
  onCommit,
  onEditText,
  onDelete,
  testID,
}: OverlayCanvasProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const [isPlaying, setIsPlaying] = useState(!reduceMotion);
  const [trashHover, setTrashHover] = useState(false);
  const gestureStart = useSharedValue<GestureOrigin | null>(null);
  const dirty = useSharedValue(false);
  const trashHoverSV = useSharedValue(false);
  // P1: plain-number paragraph sizes mirrored to the UI thread so gesture
  // hit-testing uses the same box as `textSelectionBounds` (no Skia objects
  // cross the worklet boundary).
  const textMetricsSV = useSharedValue<Record<string, TextLayerMetrics>>({});
  const textMetrics = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(resources?.text ?? {}).map(([id, resource]) => [
          id,
          {
            width: resource.width,
            height: resource.height,
            outlineWidth: resource.outlineWidth ?? 0,
          },
        ]),
      ) as Record<string, TextLayerMetrics>,
    [resources],
  );
  useEffect(() => {
    textMetricsSV.value = textMetrics;
  }, [textMetrics, textMetricsSV]);

  const { currentFrame, player } = useVideoComposition({
    composition,
    drawFrame,
    width,
    height,
    autoPlay: !reduceMotion,
    isLooping: true,
    drawWhenPaused: [liveOverlays as unknown as SharedValue<unknown>],
  });

  const handleTrashHover = useCallback((hovering: boolean) => {
    setTrashHover((current) => {
      if (current === hovering) return current;
      if (hovering) void hapticLight();
      return hovering;
    });
  }, []);

  const handleDropToTrash = useCallback(
    (id: string) => {
      // eslint-disable-next-line react-hooks/immutability -- local SharedValue reset on drop.
      trashHoverSV.value = false;
      setTrashHover(false);
      onDelete(id);
    },
    [onDelete, trashHoverSV],
  );

  const beginGesture = (
    pointX: number,
    pointY: number,
  ): void => {
    "worklet";
    if (gestureStart.value) return;
    const hit = topmostOverlayAtWithMetrics(
      liveOverlays.value,
      textMetricsSV.value,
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
      // P1 drag-to-trash: bottom 140px is the drop zone (TikTok-style).
      const absY = start.y * height + event.translationY;
      const inTrash = absY > height - TRASH_ZONE_HEIGHT;
      if (inTrash !== trashHoverSV.value) {
        // eslint-disable-next-line react-hooks/immutability -- local SharedValue written from the UI-thread gesture.
        trashHoverSV.value = inTrash;
        runOnJS(handleTrashHover)(inTrash);
      }
    })
    .onEnd(() => {
      const start = gestureStart.value;
      if (start && trashHoverSV.value) {
        dirty.value = false;
        runOnJS(handleDropToTrash)(start.id);
        return;
      }
      finishGesture();
    })
    .onFinalize(() => {
      gestureStart.value = null;
      if (trashHoverSV.value) {
        // eslint-disable-next-line react-hooks/immutability -- local SharedValue written from the UI-thread gesture.
        trashHoverSV.value = false;
        runOnJS(handleTrashHover)(false);
      }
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
      const hit = topmostOverlayAtWithMetrics(
        liveOverlays.value,
        textMetricsSV.value,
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
      const hit = topmostOverlayAtWithMetrics(
        liveOverlays.value,
        textMetricsSV.value,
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
      ? textSelectionBounds(
          selected,
          resources?.text[selected.id],
          width,
          height,
        )
      : (resources?.stickers[selected.id]
          ? {
              centerX: selected.x * width,
              centerY: selected.y * height,
              halfWidth: resources.stickers[selected.id].width / 2,
              halfHeight: resources.stickers[selected.id].height / 2,
              rotation: selected.rotation,
              scale: selected.scale,
            }
          : (stickerBounds(selected, width, height)))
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

        {selected ? (
          <View
            pointerEvents="none"
            testID="video-trash-zone"
            accessibilityLabel={t("videoEdit.deleteLayer")}
            style={[
              styles.trashZone,
              {
                bottom: 24,
                backgroundColor: trashHover
                  ? theme.color.danger
                  : theme.color.overlay,
                borderRadius: theme.radius.full,
                opacity: trashHover ? 1 : 0.92,
              },
            ]}
          >
            <Icon
              name="trash"
              size="md"
              color="textInverse"
              decorative
            />
          </View>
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
  trashZone: {
    position: "absolute",
    alignSelf: "center",
    width: 64,
    height: 64,
    alignItems: "center",
    justifyContent: "center",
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







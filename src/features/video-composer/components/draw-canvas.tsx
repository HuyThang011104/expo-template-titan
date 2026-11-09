/**
 * Freehand draw canvas (VC2.3, spec §4.5/§6.3).
 *
 * Captures one stroke at a time in a SharedValue and previews it with a
 * derived Skia path. The committed drawing lives in the draft; this component
 * only reports finished strokes. No eraser; undo/clear are handled by the
 * editor history/toolbar.
 */

import { Canvas, Path, Skia } from "react-native-skia";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
  runOnJS,
  useDerivedValue,
  useSharedValue,
} from "react-native-reanimated";

import { VIDEO_LIMITS } from "../lib/limits";
import type { VideoDrawingPoint } from "../types";

export type DrawCanvasProps = {
  width: number;
  height: number;
  color: string;
  strokeWidth: number;
  onStrokeComplete: (points: VideoDrawingPoint[]) => void;
};

const MIN_POINT_DISTANCE = 0.002;
const CAPTURE_STEP = 2;

export function DrawCanvas({
  width,
  height,
  color,
  strokeWidth,
  onStrokeComplete,
}: DrawCanvasProps) {
  const points = useSharedValue<VideoDrawingPoint[]>([]);
  const isDrawing = useSharedValue(false);

  const path = useDerivedValue(() => {
    const builder = Skia.PathBuilder.Make();
    const list = points.value;
    if (list.length === 0) return builder.build();
    builder.moveTo(list[0].x * width, list[0].y * height);
    for (let index = 1; index < list.length; index += 1) {
      builder.lineTo(list[index].x * width, list[index].y * height);
    }
    return builder.build();
  });

  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin((event) => {
      isDrawing.value = true;
      points.value = [
        {
          x: Math.min(1, Math.max(0, event.x / width)),
          y: Math.min(1, Math.max(0, event.y / height)),
        },
      ];
    })
    .onUpdate((event) => {
      if (!isDrawing.value) return;
      const list = points.value;
      if (list.length >= VIDEO_LIMITS.maxPointsPerStroke) return;
      const nextPoint = {
        x: Math.min(1, Math.max(0, event.x / width)),
        y: Math.min(1, Math.max(0, event.y / height)),
      };
      const previous = list[list.length - 1];
      const distance = Math.hypot(
        nextPoint.x - previous.x,
        nextPoint.y - previous.y,
      );
      if (distance < MIN_POINT_DISTANCE && list.length > 1) return;
      points.value = [...list, nextPoint];
    })
    .onEnd(() => {
      const finished = points.value;
      isDrawing.value = false;
      points.value = [];
      if (finished.length >= CAPTURE_STEP) {
        runOnJS(onStrokeComplete)(finished);
      }
    })
    .onFinalize(() => {
      isDrawing.value = false;
    });

  return (
    <GestureDetector gesture={pan}>
      <View style={{ width, height }} testID="video-draw-canvas">
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Path
            path={path}
            color={color}
            style="stroke"
            strokeWidth={strokeWidth}
            strokeCap="round"
            strokeJoin="round"
          />
        </Canvas>
      </View>
    </GestureDetector>
  );
}



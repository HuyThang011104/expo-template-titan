/**
 * Overlay model, pure geometry, and the shared draw pass (VC2.1, spec §6).
 *
 * This module never imports the Skia runtime: it only consumes the resource
 * objects built in `overlay-assets.ts` and type-only Skia interfaces. That
 * keeps normalized -> pixel math, hit-testing, ordering, and limit checks
 * unit-testable without a device. The same `drawOverlays` worklet runs in the
 * preview runtime and the export runtime.
 */

import type {
  SkCanvas,
  SkImage,
  SkPaint,
  SkParagraph,
  SkPath,
  SkRRect,
} from "react-native-skia";

import type {
  VideoDraftOverlays,
  VideoDrawing,
  VideoStickerOverlay,
  VideoTextOverlay,
} from "../types";
import { VIDEO_LIMITS } from "./limits";

export const MIN_OVERLAY_SCALE = 0.2;
export const MAX_OVERLAY_SCALE = 4;
export const MIN_TEXT_OPACITY = 0.3;
export const DRAWING_LAYER_Z = 0;

export type OverlayTextResource = {
  id: string;
  paragraph: SkParagraph;
  /** Paragraph origin relative to the layer center. */
  drawX: number;
  drawY: number;
  /** Rendered text width (longest line) and paragraph height, in px. */
  width: number;
  height: number;
  maxWidth: number;
  background: SkRRect | null;
  backgroundPaint: SkPaint | null;
  /** P1: stroke width used for the outline shadows, in px (0 when off). */
  outlineWidth: number;
};

export type OverlayStickerResource = {
  id: string;
  image: SkImage;
  width: number;
  height: number;
};

export type OverlayDrawingResource = {
  path: SkPath;
  paint: SkPaint;
};

/**
 * Decoded/cached Skia objects for one canvas size. Rebuild on content changes
 * only; transforms are read from the live overlay state every frame.
 */
export type OverlayDrawResources = {
  width: number;
  height: number;
  shortSide: number;
  text: Record<string, OverlayTextResource>;
  stickers: Record<string, OverlayStickerResource>;
  drawing: OverlayDrawingResource | null;
  stickerPaint: SkPaint;
  opacityPaint: SkPaint;
};

export type OverlayBounds = {
  centerX: number;
  centerY: number;
  halfWidth: number;
  halfHeight: number;
  rotation: number;
  scale: number;
};

export function shortSideOf(width: number, height: number): number {
  "worklet";
  return Math.min(width, height);
}

export function clamp01(value: number): number {
  "worklet";
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function clampOverlayScale(scale: number): number {
  "worklet";
  if (!Number.isFinite(scale)) return 1;
  return Math.min(MAX_OVERLAY_SCALE, Math.max(MIN_OVERLAY_SCALE, scale));
}

export function clampTextOpacity(opacity: number): number {
  "worklet";
  if (!Number.isFinite(opacity)) return 1;
  return Math.min(1, Math.max(MIN_TEXT_OPACITY, opacity));
}

export function normalizedToPixels(value: number, length: number): number {
  "worklet";
  return clamp01(value) * length;
}

export function sortedByZ<T extends { z: number }>(layers: readonly T[]): T[] {
  "worklet";
  return [...layers].sort((a, b) => a.z - b.z);
}

export function nextOverlayZ(overlays: VideoDraftOverlays): number {
  let max = DRAWING_LAYER_Z;
  for (const layer of overlays.text) max = Math.max(max, layer.z);
  for (const layer of overlays.stickers) max = Math.max(max, layer.z);
  return max + 1;
}

/** Drawing is always underneath; sticker and text z order comes from `z`. */
export function drawOrder(overlays: VideoDraftOverlays): {
  drawing: VideoDrawing | null;
  stickers: VideoStickerOverlay[];
  text: VideoTextOverlay[];
} {
  "worklet";
  return {
    drawing: overlays.drawing,
    stickers: sortedByZ(overlays.stickers),
    text: sortedByZ(overlays.text),
  };
}

function textLineCount(text: string): number {
  "worklet";
  if (text.length === 0) return 1;
  return text.split("\n").length;
}

/** Cheap selection hit box before Skia metrics exist. */
export function estimateTextBounds(
  overlay: VideoTextOverlay,
  width: number,
  height: number,
): OverlayBounds {
  "worklet";
  const shortSide = shortSideOf(width, height);
  const fontSize = Math.max(1, overlay.fontSize * shortSide);
  const maxWidth = width * 0.9;
  const longest = Math.max(
    ...overlay.text.split("\n").map((line) => line.length),
    1,
  );
  const estimatedWidth = Math.min(maxWidth, longest * fontSize * 0.58);
  const lineHeight = fontSize * 1.25;
  const lines = textLineCount(overlay.text);

  return {
    centerX: overlay.x * width,
    centerY: overlay.y * height,
    halfWidth: estimatedWidth / 2,
    halfHeight: (lineHeight * lines) / 2,
    rotation: overlay.rotation,
    scale: overlay.scale,
  };
}

/**
 * P1: selection box from the real Skia paragraph metrics. `resource.width`
 * is the longest line and `resource.height` the paragraph height; padding
 * mirrors `buildTextResource` (background pill + outline stroke) so the RN
 * box matches what `drawOverlays` paints. Falls back to the heuristic when
 * the resource is missing (first frame, decode failure).
 */
/** Lightweight paragraph metrics safe to pass into gesture worklets. */
export type TextLayerMetrics = {
  width: number;
  height: number;
  outlineWidth: number;
};

export function textSelectionBounds(
  overlay: VideoTextOverlay,
  resource: OverlayTextResource | null | undefined,
  width: number,
  height: number,
): OverlayBounds {
  "worklet";
  if (!resource) return estimateTextBounds(overlay, width, height);
  const shortSideBox = shortSideOf(width, height);
  const fontSizeBox = Math.max(1, overlay.fontSize * shortSideBox);
  const backgroundPaddingBox = overlay.background ? fontSizeBox * 0.35 : 0;
  const paddingBox =
    backgroundPaddingBox + (resource.outlineWidth ?? 0);
  return {
    centerX: overlay.x * width,
    centerY: overlay.y * height,
    halfWidth: resource.width / 2 + paddingBox,
    halfHeight: resource.height / 2 + paddingBox,
    rotation: overlay.rotation,
    scale: overlay.scale,
  };
}

/** Same box as `textSelectionBounds` but from plain numbers (worklet-safe). */
export function textSelectionBoundsWithSize(
  overlay: VideoTextOverlay,
  size: TextLayerMetrics | null | undefined,
  width: number,
  height: number,
): OverlayBounds {
  "worklet";
  if (!size) return estimateTextBounds(overlay, width, height);
  const shortSide = shortSideOf(width, height);
  const fontSize = Math.max(1, overlay.fontSize * shortSide);
  const backgroundPadding = overlay.background ? fontSize * 0.35 : 0;
  const padding = backgroundPadding + (size.outlineWidth ?? 0);
  return {
    centerX: overlay.x * width,
    centerY: overlay.y * height,
    halfWidth: size.width / 2 + padding,
    halfHeight: size.height / 2 + padding,
    rotation: overlay.rotation,
    scale: overlay.scale,
  };
}

export function stickerBounds(
  overlay: VideoStickerOverlay,
  width: number,
  height: number,
): OverlayBounds {
  "worklet";
  const shortSide = shortSideOf(width, height);
  const size = Math.max(1, overlay.size * shortSide);

  return {
    centerX: overlay.x * width,
    centerY: overlay.y * height,
    halfWidth: size / 2,
    halfHeight: size / 2,
    rotation: overlay.rotation,
    scale: overlay.scale,
  };
}

/**
 * Inverse-transform a point into layer space, then test the base box. Used by
 * the tap/pan gesture to select the topmost layer under the finger.
 */
export function hitTestBounds(
  pointX: number,
  pointY: number,
  bounds: OverlayBounds,
): boolean {
  "worklet";
  const radians = (-bounds.rotation * Math.PI) / 180;
  const dx = pointX - bounds.centerX;
  const dy = pointY - bounds.centerY;
  const localX =
    (dx * Math.cos(radians) - dy * Math.sin(radians)) / bounds.scale;
  const localY =
    (dx * Math.sin(radians) + dy * Math.cos(radians)) / bounds.scale;

  return (
    Math.abs(localX) <= bounds.halfWidth &&
    Math.abs(localY) <= bounds.halfHeight
  );
}

export function hitTestOverlay(
  pointX: number,
  pointY: number,
  overlay: VideoTextOverlay | VideoStickerOverlay,
  width: number,
  height: number,
  resources?: OverlayDrawResources | null,
): boolean {
  "worklet";
  const bounds =
    overlay.kind === "text"
      ? textSelectionBounds(overlay, resources?.text[overlay.id], width, height)
      : stickerBounds(overlay, width, height);
  return hitTestBounds(pointX, pointY, bounds);
}

/** Topmost text/sticker under a point, or null. Drawing is not selectable. */
export function topmostOverlayAt(
  overlays: VideoDraftOverlays,
  pointX: number,
  pointY: number,
  width: number,
  height: number,
  resources?: OverlayDrawResources | null,
): VideoTextOverlay | VideoStickerOverlay | null {
  "worklet";
  const candidates: (VideoTextOverlay | VideoStickerOverlay)[] = [
    ...overlays.text,
    ...overlays.stickers,
  ].sort((a, b) => b.z - a.z);

  for (const overlay of candidates) {
    if (hitTestOverlay(pointX, pointY, overlay, width, height, resources))
      return overlay;
  }
  return null;
}

/**
 * Worklet-safe hit test using pre-extracted paragraph sizes. `resources`
 * holds Skia objects and cannot cross into the gesture worklet, so the
 * canvas syncs only `{width,height,outlineWidth}` per text id.
 */
export function topmostOverlayAtWithMetrics(
  overlays: VideoDraftOverlays,
  metrics: Record<string, TextLayerMetrics>,
  pointX: number,
  pointY: number,
  width: number,
  height: number,
): VideoTextOverlay | VideoStickerOverlay | null {
  "worklet";
  const candidates: (VideoTextOverlay | VideoStickerOverlay)[] = [
    ...overlays.text,
    ...overlays.stickers,
  ].sort((a, b) => b.z - a.z);

  for (const overlay of candidates) {
    const bounds =
      overlay.kind === "text"
        ? textSelectionBoundsWithSize(overlay, metrics[overlay.id], width, height)
        : stickerBounds(overlay, width, height);
    if (hitTestBounds(pointX, pointY, bounds)) return overlay;
  }
  return null;
}

export function moveOverlayBy(
  overlay: VideoTextOverlay | VideoStickerOverlay,
  deltaXPx: number,
  deltaYPx: number,
  width: number,
  height: number,
): { x: number; y: number } {
  "worklet";
  return {
    x: clamp01(overlay.x + deltaXPx / width),
    y: clamp01(overlay.y + deltaYPx / height),
  };
}

export function findOverlayById(
  overlays: VideoDraftOverlays,
  id: string,
): VideoTextOverlay | VideoStickerOverlay | null {
  "worklet";
  for (const layer of overlays.text) if (layer.id === id) return layer;
  for (const layer of overlays.stickers) if (layer.id === id) return layer;
  return null;
}

export type OverlayTransformPatch = Partial<
  Pick<
    VideoTextOverlay,
    "x" | "y" | "scale" | "rotation" | "opacity"
  >
>;

/** Returns a new overlay tree with one layer's transform patched. */
export function patchOverlayTransform(
  overlays: VideoDraftOverlays,
  id: string,
  patch: OverlayTransformPatch,
): VideoDraftOverlays {
  "worklet";
  return {
    drawing: overlays.drawing,
    text: overlays.text.map((layer) =>
      layer.id === id ? { ...layer, ...patch } : layer,
    ),
    stickers: overlays.stickers.map((layer) =>
      layer.id === id ? { ...layer, ...patch } : layer,
    ),
  };
}

export function removeOverlayById(
  overlays: VideoDraftOverlays,
  id: string,
): VideoDraftOverlays {
  "worklet";
  return {
    drawing: overlays.drawing,
    text: overlays.text.filter((layer) => layer.id !== id),
    stickers: overlays.stickers.filter((layer) => layer.id !== id),
  };
}
export type OverlayLimitCode =
  | "TEXT_LIMIT"
  | "STICKER_LIMIT"
  | "TEXT_TOO_LONG"
  | "DRAWING_STROKE_LIMIT"
  | "DRAWING_POINT_LIMIT"
  | "DRAWING_TOTAL_POINT_LIMIT";

/** Checks all overlay limits without mutating anything. */
export function checkOverlayLimits(
  overlays: VideoDraftOverlays,
  extraTextLength = 0,
): OverlayLimitCode | null {
  if (overlays.text.length > VIDEO_LIMITS.maxTextLayers) return "TEXT_LIMIT";
  if (overlays.stickers.length > VIDEO_LIMITS.maxStickerLayers) {
    return "STICKER_LIMIT";
  }
  if (
    overlays.text.some(
      (layer) =>
        layer.text.length + extraTextLength > VIDEO_LIMITS.maxTextLength,
    )
  ) {
    return "TEXT_TOO_LONG";
  }

  const drawing = overlays.drawing;
  if (!drawing) return null;
  if (drawing.strokes.length > VIDEO_LIMITS.maxDrawingStrokes) {
    return "DRAWING_STROKE_LIMIT";
  }
  let total = 0;
  for (const stroke of drawing.strokes) {
    if (stroke.points.length > VIDEO_LIMITS.maxPointsPerStroke) {
      return "DRAWING_POINT_LIMIT";
    }
    total += stroke.points.length;
  }
  if (total > VIDEO_LIMITS.maxTotalPoints) return "DRAWING_TOTAL_POINT_LIMIT";
  return null;
}

/**
 * Draw pass shared by preview and export. Order: video (already drawn), then
 * strokes, then stickers by z, then text by z. Resources are built and cached
 * elsewhere; this function only reads transforms and never allocates Skia
 * objects per frame.
 */
export function drawOverlays(
  canvas: SkCanvas,
  overlays: VideoDraftOverlays,
  resources: OverlayDrawResources,
  width: number,
  height: number,
): void {
  "worklet";
  const order = drawOrder(overlays);

  if (order.drawing && resources.drawing) {
    canvas.drawPath(resources.drawing.path, resources.drawing.paint);
  }

  for (const sticker of order.stickers) {
    const resource = resources.stickers[sticker.id];
    if (!resource) continue;
    canvas.save();
    canvas.translate(sticker.x * width, sticker.y * height);
    canvas.rotate(sticker.rotation, 0, 0);
    canvas.scale(sticker.scale, sticker.scale);
    resources.stickerPaint.setAlphaf(sticker.opacity);
    canvas.drawImage(
      resource.image,
      -resource.width / 2,
      -resource.height / 2,
      resources.stickerPaint,
    );
    canvas.restore();
  }

  for (const text of order.text) {
    const resource = resources.text[text.id];
    if (!resource) continue;
    canvas.save();
    canvas.translate(text.x * width, text.y * height);
    canvas.rotate(text.rotation, 0, 0);
    canvas.scale(text.scale, text.scale);

    const faded = text.opacity < 1;
    if (faded) {
      resources.opacityPaint.setAlphaf(text.opacity);
      canvas.saveLayer(resources.opacityPaint);
    }
    if (resource.background && resource.backgroundPaint) {
      canvas.drawRRect(resource.background, resource.backgroundPaint);
    }
    resource.paragraph.paint(canvas, resource.drawX, resource.drawY);
    if (faded) canvas.restore();
    canvas.restore();
  }
}


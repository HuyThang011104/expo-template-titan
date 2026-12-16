/**
 * Overlay asset registry + Skia resource builder (VC2.1, spec §6.5).
 *
 * Fonts and stickers are embedded as base64 in `overlay-assets.generated.ts`
 * so both the preview worklet runtime and the export runtime can decode them
 * from bytes. Typefaces, sticker images, paragraphs, and paints are built once
 * per canvas size and cached; the draw pass never allocates them per frame.
 */

import {
  FontStyle,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  TextAlign,
  type SkImage,
  type SkParagraph,
  type SkParagraphStyle,
  type SkTypefaceFontProvider,
  type SkTextStyle,
} from "react-native-skia";

import { colors } from "@/shared/ui";

import type {
  VideoDraftOverlays,
  VideoDrawing,
  VideoStickerOverlay,
  VideoTextFont,
  VideoTextOverlay,
} from "../types";
import {
  OVERLAY_FONT_ASSETS,
  OVERLAY_STICKER_ASSETS,
  type OverlayStickerAsset,
} from "./overlay-assets.generated";
import {
  clampTextOpacity,
  shortSideOf,
  type OverlayDrawResources,
  type OverlayDrawingResource,
  type OverlayStickerResource,
  type OverlayTextResource,
} from "./overlay-renderer";

export {
  OVERLAY_FONT_ASSETS,
  OVERLAY_STICKER_ASSETS,
  OVERLAY_STICKER_PACKS,
  type OverlayFontAsset,
  type OverlayStickerAsset,
} from "./overlay-assets.generated";

export const OVERLAY_BACKGROUND_DEFAULT = colors.light.textPrimary;

export type OverlayColorChoice = {
  id: string;
  hex: string;
};

/** Six text colors, resolved from design tokens (no raw literals). */
export const OVERLAY_TEXT_COLORS: OverlayColorChoice[] = [
  { id: "white", hex: colors.light.onPrimary },
  { id: "black", hex: colors.light.textPrimary },
  { id: "red", hex: colors.light.danger },
  { id: "yellow", hex: colors.dark.warning },
  { id: "green", hex: colors.dark.success },
  { id: "blue", hex: colors.light.primary },
];

export const OVERLAY_DRAW_COLORS: OverlayColorChoice[] = [
  { id: "red", hex: colors.light.danger },
  { id: "yellow", hex: colors.dark.warning },
  { id: "green", hex: colors.dark.success },
  { id: "blue", hex: colors.light.primary },
  { id: "white", hex: colors.light.onPrimary },
  { id: "black", hex: colors.light.textPrimary },
];

const FALLBACK_FAMILY = "TitanSans";
const SYSTEM_FALLBACK_FAMILY = "TitanSystem";

const stickerAssetById = new Map<string, OverlayStickerAsset>(
  OVERLAY_STICKER_ASSETS.map((asset) => [asset.id, asset]),
);

const stickerImageCache = new Map<string, SkImage | null>();
let fontProvider: SkTypefaceFontProvider | null = null;

export function getStickerAsset(
  stickerId: string,
): OverlayStickerAsset | undefined {
  return stickerAssetById.get(stickerId);
}

export function stickersInPack(pack: string): OverlayStickerAsset[] {
  return OVERLAY_STICKER_ASSETS.filter((asset) => asset.pack === pack);
}

export function textFontFamily(font: VideoTextFont): string {
  return OVERLAY_FONT_ASSETS[font].family;
}

/** Registers every bundled face; missing glyphs fall back to TitanSans. */
function getFontProvider(): SkTypefaceFontProvider {
  if (fontProvider) return fontProvider;

  const provider = Skia.TypefaceFontProvider.Make();
  for (const asset of Object.values(OVERLAY_FONT_ASSETS)) {
    try {
      const typeface = Skia.Typeface.MakeFreeTypeFaceFromData(
        Skia.Data.fromBase64(asset.base64),
      );
      if (typeface) provider.registerFont(typeface, asset.family);
    } catch {
      // A missing face degrades to the remaining registered families.
    }
  }

  // Emoji and unusual scripts are not in the bundled OFL faces. Register one
  // system face as the last fallback; failure is non-fatal.
  try {
    const system = Skia.FontMgr.System();
    for (const family of [
      "Apple Color Emoji",
      "Noto Color Emoji",
      "Segoe UI Emoji",
      "sans-serif",
    ]) {
      try {
        const typeface = system.matchFamilyStyle(family, FontStyle.Normal);
        if (typeface) {
          provider.registerFont(typeface, SYSTEM_FALLBACK_FAMILY);
          break;
        }
      } catch {
        // Try the next family name.
      }
    }
  } catch {
    // System font manager unavailable; text still uses bundled faces.
  }

  fontProvider = provider;
  return provider;
}

function getStickerImage(stickerId: string): SkImage | null {
  if (stickerImageCache.has(stickerId)) {
    return stickerImageCache.get(stickerId) ?? null;
  }
  const asset = stickerAssetById.get(stickerId);
  if (!asset) {
    stickerImageCache.set(stickerId, null);
    return null;
  }
  try {
    const image = Skia.Image.MakeImageFromEncoded(
      Skia.Data.fromBase64(asset.base64),
    );
    stickerImageCache.set(stickerId, image);
    return image;
  } catch {
    stickerImageCache.set(stickerId, null);
    return null;
  }
}

function textStyles(
  layer: VideoTextOverlay,
  sizePx: number,
): {
  paragraphStyle: SkParagraphStyle;
  textStyle: SkTextStyle;
} {
  const family = textFontFamily(layer.font);
  const fontFamilies =
    family === FALLBACK_FAMILY
      ? [family, SYSTEM_FALLBACK_FAMILY]
      : [family, FALLBACK_FAMILY, SYSTEM_FALLBACK_FAMILY];
  // P1 outline: Skia paragraphs have no stroke style, so simulate it with
  // 8 shadows around the glyphs in the outline color (TikTok classic look).
  // Same pass runs in preview and export, so WYSIWYG holds.
  const outlineWidth = layer.outline ? Math.max(1, sizePx * 0.12) : 0;
  const outlineColor = Skia.Color(layer.outlineColor ?? "#000000");
  const textStyle: SkTextStyle = {
    color: Skia.Color(layer.color),
    fontFamilies,
    ["fontSize"]: sizePx,
    locale: "vi",
    ...(outlineWidth > 0
      ? {
          shadows: [
            { color: outlineColor, offset: { x: outlineWidth, y: 0 }, blurRadius: 0 },
            { color: outlineColor, offset: { x: -outlineWidth, y: 0 }, blurRadius: 0 },
            { color: outlineColor, offset: { x: 0, y: outlineWidth }, blurRadius: 0 },
            { color: outlineColor, offset: { x: 0, y: -outlineWidth }, blurRadius: 0 },
            { color: outlineColor, offset: { x: outlineWidth, y: outlineWidth }, blurRadius: 0 },
            { color: outlineColor, offset: { x: -outlineWidth, y: outlineWidth }, blurRadius: 0 },
            { color: outlineColor, offset: { x: outlineWidth, y: -outlineWidth }, blurRadius: 0 },
            { color: outlineColor, offset: { x: -outlineWidth, y: -outlineWidth }, blurRadius: 0 },
          ],
        }
      : {}),
  };
  const paragraphStyle: SkParagraphStyle = {
    textAlign:
      layer.align === "left"
        ? TextAlign.Left
        : layer.align === "right"
          ? TextAlign.Right
          : TextAlign.Center,
    textStyle,
  };
  return { paragraphStyle, textStyle };
}

function buildTextResource(
  layer: VideoTextOverlay,
  width: number,
  height: number,
): OverlayTextResource | null {
  const shortSide = shortSideOf(width, height);
  const fontSize = Math.max(1, layer["fontSize"] * shortSide);
  const maxWidth = width * 0.9;
  const { paragraphStyle, textStyle } = textStyles(layer, fontSize);

  const builder = Skia.ParagraphBuilder.Make(
    paragraphStyle,
    getFontProvider(),
  );
  builder.pushStyle(textStyle);
  builder.addText(layer.text);
  builder.pop();
  const paragraph: SkParagraph = builder.build();
  paragraph.layout(maxWidth);

  const paragraphHeight = Math.max(1, paragraph.getHeight());
  const lineWidth = Math.max(0, paragraph.getLongestLine());
  const drawY = -paragraphHeight / 2;
  const drawX = -maxWidth / 2;
  const offset =
    layer.align === "center"
      ? (maxWidth - lineWidth) / 2
      : layer.align === "right"
        ? maxWidth - lineWidth
        : 0;
  const textLeft = drawX + offset;

  let background = null;
  let backgroundPaint = null;
  if (layer.background && lineWidth > 0) {
    const padding = fontSize * 0.35;
    const radius = fontSize * 0.4;
    background = Skia.RRectXY(
      Skia.XYWHRect(
        textLeft - padding,
        drawY - padding,
        lineWidth + padding * 2,
        paragraphHeight + padding * 2,
      ),
      radius,
      radius,
    );
    backgroundPaint = Skia.Paint();
    backgroundPaint.setAntiAlias(true);
    backgroundPaint.setStyle(PaintStyle.Fill);
    backgroundPaint.setColor(Skia.Color(layer.backgroundColor));
  }

  return {
    id: layer.id,
    paragraph,
    drawX,
    drawY,
    width: lineWidth,
    height: paragraphHeight,
    maxWidth,
    background,
    backgroundPaint,
    outlineWidth: layer.outline ? Math.max(1, fontSize * 0.12) : 0,
  };
}

function buildStickerResource(
  layer: VideoStickerOverlay,
  width: number,
  height: number,
): OverlayStickerResource | null {
  const image = getStickerImage(layer.stickerId);
  if (!image) return null;
  const size = Math.max(1, layer.size * shortSideOf(width, height));
  return { id: layer.id, image, width: size, height: size };
}

function buildDrawingResource(
  drawing: VideoDrawing,
  width: number,
  height: number,
): OverlayDrawingResource | null {
  if (!drawing.strokes.some((stroke) => stroke.points.length > 0)) return null;

  const builder = Skia.PathBuilder.Make();
  for (const stroke of drawing.strokes) {
    const [first, ...rest] = stroke.points;
    if (!first) continue;
    builder.moveTo(first.x * width, first.y * height);
    for (const point of rest) {
      builder.lineTo(point.x * width, point.y * height);
    }
  }

  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setStyle(PaintStyle.Stroke);
  paint.setStrokeCap(StrokeCap.Round);
  paint.setStrokeJoin(StrokeJoin.Round);
  paint.setStrokeWidth(
    Math.max(1, drawing.width * shortSideOf(width, height)),
  );
  paint.setColor(Skia.Color(drawing.color));

  return { path: builder.build(), paint };
}

/**
 * Builds every cached resource for one canvas size. Transforms are intentionally
 * ignored so a drag never rebuilds paragraphs or decodes stickers.
 */
export function buildOverlayResources(
  overlays: VideoDraftOverlays,
  width: number,
  height: number,
): OverlayDrawResources {
  const text: Record<string, OverlayTextResource> = {};
  for (const layer of overlays.text) {
    try {
      const resource = buildTextResource(layer, width, height);
      if (resource) text[layer.id] = resource;
    } catch {
      // A paragraph failure must not block the editor or the export.
    }
  }

  const stickers: Record<string, OverlayStickerResource> = {};
  for (const layer of overlays.stickers) {
    try {
      const resource = buildStickerResource(layer, width, height);
      if (resource) stickers[layer.id] = resource;
    } catch {
      // Skip stickers that cannot decode.
    }
  }

  let drawing: OverlayDrawingResource | null = null;
  if (overlays.drawing) {
    try {
      drawing = buildDrawingResource(overlays.drawing, width, height);
    } catch {
      drawing = null;
    }
  }

  return {
    width,
    height,
    shortSide: shortSideOf(width, height),
    text,
    stickers,
    drawing,
    stickerPaint: Skia.Paint(),
    opacityPaint: Skia.Paint(),
  };
}

/** Test seam: clears cached host objects between sessions. */
export function clearOverlayResourceCache(): void {
  stickerImageCache.clear();
  fontProvider = null;
}

export function normalizeTextOpacity(opacity: number): number {
  return clampTextOpacity(opacity);
}










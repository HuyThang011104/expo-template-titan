/**
 * Local video metadata with graceful degradation.
 *
 * - Tries the `MediaPipeline` native module first (exact bytes/dimensions).
 * - Falls back to picker-reported values on web, Expo Go, or stale dev
 *   clients — callers always get a usable answer, never a throw.
 * - Native payloads are sanitized: a misbehaving module degrades field by
 *   field instead of poisoning the upload validation downstream.
 */

import { requireOptionalNativeModule } from "expo";

import { logger } from "../observability/logger";
import type { PickedMedia } from "./picker";

export type NativeVideoMetadata = {
  width: number;
  height: number;
  durationMs: number;
  fileSize: number | null;
  rotationDegrees: 0 | 90 | 180 | 270;
  codec: string | null;
  bitDepth: 8 | 10 | null;
  isHdr: boolean | null;
  hasAudio: boolean;
};

export type LocalVideoMetadata = NativeVideoMetadata & {
  source: "native" | "picker";
};

type MediaPipelineNativeModule = {
  getVideoMetadata: (uri: string) => Promise<Partial<NativeVideoMetadata>>;
};

function pickerFallback(asset: PickedMedia): LocalVideoMetadata {
  return {
    width: asset.width,
    height: asset.height,
    durationMs: asset.duration ?? 0,
    fileSize: asset.fileSize ?? null,
    rotationDegrees: 0,
    codec: null,
    bitDepth: null,
    isHdr: null,
    hasAudio: false,
    source: "picker",
  };
}

function num(
  value: unknown,
  backup: number,
  { integer = false }: { integer?: boolean } = {},
): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return backup;
  }
  return integer ? Math.round(value) : value;
}

function rotation(value: unknown): 0 | 90 | 180 | 270 {
  return value === 90 || value === 180 || value === 270 ? value : 0;
}

function codec(value: unknown): string | null {
  return typeof value === "string" && value.length > 0
    ? value.toLowerCase()
    : null;
}

function bitDepth(value: unknown): 8 | 10 | null {
  return value === 8 || value === 10 ? value : null;
}

function isHdr(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function hasAudio(value: unknown, backup: boolean): boolean {
  return typeof value === "boolean" ? value : backup;
}

function sanitize(
  meta: Partial<NativeVideoMetadata> | null | undefined,
  fallback: LocalVideoMetadata,
): NativeVideoMetadata {
  return {
    width: num(meta?.width, fallback.width, { integer: true }),
    height: num(meta?.height, fallback.height, { integer: true }),
    durationMs: num(meta?.durationMs, fallback.durationMs, { integer: true }),
    fileSize:
      typeof meta?.fileSize === "number" &&
      Number.isFinite(meta.fileSize) &&
      meta.fileSize >= 0
        ? Math.round(meta.fileSize)
        : fallback.fileSize,
    rotationDegrees: rotation(meta?.rotationDegrees),
    codec: codec(meta?.codec),
    bitDepth: bitDepth(meta?.bitDepth),
    isHdr: isHdr(meta?.isHdr),
    hasAudio: hasAudio(meta?.hasAudio, fallback.hasAudio),
  };
}

export async function getLocalVideoMetadata(
  asset: PickedMedia,
): Promise<LocalVideoMetadata> {
  const fallback = pickerFallback(asset);
  try {
    const mod =
      requireOptionalNativeModule<MediaPipelineNativeModule>("MediaPipeline");
    if (!mod) return fallback;
    const meta = await mod.getVideoMetadata(asset.uri);
    return { ...sanitize(meta, fallback), source: "native" };
  } catch {
    logger.warn("[media] native metadata failed, using picker values");
    return fallback;
  }
}

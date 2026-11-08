/**
 * Disk-space guard before an export (spec §9.6 / §10).
 *
 * Required free space is `2 × estimated output + 200 MB`: the estimate covers
 * the final MP4, the `.tmp` MP4 written during export, and temp JPEG frames.
 */

import { VideoComposerError } from "./errors";
import {
  EXPORT_AUDIO_BIT_RATE,
  EXPORT_BIT_RATE,
} from "./composition";

export const STORAGE_HEADROOM_BYTES = 200 * 1024 * 1024;

/** Conservative bytes for an export of `durationMs`, including overhead. */
export function estimateExportBytes(durationMs: number): number {
  const seconds = Math.max(0, durationMs) / 1000;
  const bitsPerSecond = EXPORT_BIT_RATE + EXPORT_AUDIO_BIT_RATE;
  return Math.ceil((seconds * bitsPerSecond * 1.1) / 8);
}

export function requiredFreeBytes(estimatedExportBytes: number): number {
  return estimatedExportBytes * 2 + STORAGE_HEADROOM_BYTES;
}

export function hasStorageFor(
  availableBytes: number,
  estimatedExportBytes: number,
): boolean {
  return (
    Number.isFinite(availableBytes) &&
    availableBytes >= requiredFreeBytes(estimatedExportBytes)
  );
}

export function assertStorageFor(
  availableBytes: number,
  estimatedExportBytes: number,
): void {
  if (!hasStorageFor(availableBytes, estimatedExportBytes)) {
    throw new VideoComposerError("STORAGE_LOW");
  }
}

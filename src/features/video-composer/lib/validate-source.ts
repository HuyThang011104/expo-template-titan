/**
 * Source metadata validation (§7.3). Runs after the source has been copied
 * into the draft, on metadata read from the copied file — never on the
 * picker's numbers.
 */

import type { LocalVideoMetadata } from "@/shared/media";

import { VIDEO_LIMITS } from "./limits";

export type SourceValidationErrorCode =
  | "TOO_SHORT"
  | "TOO_LONG"
  | "SIZE_UNKNOWN"
  | "TOO_LARGE"
  | "RESOLUTION_TOO_LOW"
  | "RESOLUTION_TOO_HIGH"
  | "UNSUPPORTED_CODEC"
  | "HDR_UNSUPPORTED"
  | "COLOR_UNKNOWN";

export type SourceValidation =
  | { ok: true }
  | { ok: false; code: SourceValidationErrorCode; message: string };

const H264 = new Set(["h264", "avc1", "avc3"]);
const HEVC = new Set(["hevc", "hvc1", "hev1"]);

function fail(
  code: SourceValidationErrorCode,
  message: string,
): SourceValidation {
  return { ok: false, code, message };
}

export function validateSource(
  metadata: LocalVideoMetadata,
): SourceValidation {
  const { width, height, durationMs, fileSize, bitDepth, isHdr } = metadata;

  if (durationMs < VIDEO_LIMITS.minSourceDurationMs) {
    return fail("TOO_SHORT", "Video is too short");
  }
  if (durationMs > VIDEO_LIMITS.maxSourceDurationMs) {
    return fail("TOO_LONG", "Video is longer than 10 minutes");
  }
  if (fileSize === null) {
    return fail("SIZE_UNKNOWN", "Couldn't read the video file size");
  }
  if (fileSize > VIDEO_LIMITS.maxSourceFileBytes) {
    return fail("TOO_LARGE", "Video is too large");
  }

  const shortSide = Math.min(width, height);
  const longSide = Math.max(width, height);
  if (shortSide < VIDEO_LIMITS.minSourceShortSide) {
    return fail("RESOLUTION_TOO_LOW", "Video resolution is too low");
  }
  if (longSide > VIDEO_LIMITS.maxSourceLongSide) {
    return fail("RESOLUTION_TOO_HIGH", "Video is larger than 4K");
  }

  const normalizedCodec = metadata.codec?.toLowerCase() ?? null;
  const isH264 = normalizedCodec !== null && H264.has(normalizedCodec);
  const isHevc = normalizedCodec !== null && HEVC.has(normalizedCodec);
  if (!isH264 && !isHevc) {
    return fail("UNSUPPORTED_CODEC", "Unsupported video format");
  }

  if (isHdr === true || bitDepth === 10) {
    return fail("HDR_UNSUPPORTED", "HDR video is not supported yet");
  }
  // Fail closed when the platform cannot tell us the color pipeline. H.264 V1
  // is always 8-bit; HEVC can be 10-bit, so unknown depth there is rejected.
  if (isHdr === null) {
    return fail("COLOR_UNKNOWN", "Couldn't verify this video's color");
  }
  if (bitDepth === null && !isH264) {
    return fail("COLOR_UNKNOWN", "Couldn't verify this video's color");
  }

  // Rotation metadata is accepted; the engine applies it.
  return { ok: true };
}

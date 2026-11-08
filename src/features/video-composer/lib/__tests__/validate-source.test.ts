/**
 * Source validation table from §7.3.
 */

import type { LocalVideoMetadata } from "@/shared/media";

import { validateSource } from "../validate-source";

function metadata(
  overrides: Partial<LocalVideoMetadata> = {},
): LocalVideoMetadata {
  return {
    width: 1080,
    height: 1920,
    durationMs: 37_000,
    fileSize: 48_000_000,
    rotationDegrees: 0,
    codec: "h264",
    bitDepth: 8,
    isHdr: false,
    hasAudio: true,
    source: "native",
    ...overrides,
  };
}

describe("validateSource", () => {
  it("accepts a valid vertical 1080p H.264 clip", () => {
    expect(validateSource(metadata())).toEqual({ ok: true });
  });

  it("accepts rotation metadata", () => {
    expect(validateSource(metadata({ rotationDegrees: 90 }))).toEqual({
      ok: true,
    });
    expect(validateSource(metadata({ rotationDegrees: 270 }))).toEqual({
      ok: true,
    });
  });

  it("rejects durations outside 1 s – 10 minutes", () => {
    expect(validateSource(metadata({ durationMs: 999 }))).toMatchObject({
      ok: false,
      code: "TOO_SHORT",
    });
    expect(validateSource(metadata({ durationMs: 600_001 }))).toMatchObject({
      ok: false,
      code: "TOO_LONG",
    });
  });

  it("rejects oversized and unreadable files", () => {
    expect(
      validateSource(metadata({ fileSize: 500 * 1024 * 1024 + 1 })),
    ).toMatchObject({ ok: false, code: "TOO_LARGE" });
    expect(validateSource(metadata({ fileSize: null }))).toMatchObject({
      ok: false,
      code: "SIZE_UNKNOWN",
    });
  });

  it("rejects resolutions below 480p and above 4K", () => {
    expect(
      validateSource(metadata({ width: 640, height: 360 })),
    ).toMatchObject({ ok: false, code: "RESOLUTION_TOO_LOW" });
    expect(
      validateSource(metadata({ width: 4097, height: 1080 })),
    ).toMatchObject({ ok: false, code: "RESOLUTION_TOO_HIGH" });
  });

  it("only accepts H.264 / HEVC codecs", () => {
    expect(validateSource(metadata({ codec: "h264" }))).toEqual({ ok: true });
    expect(validateSource(metadata({ codec: "hevc" }))).toEqual({ ok: true });
    expect(validateSource(metadata({ codec: "vp9" }))).toMatchObject({
      ok: false,
      code: "UNSUPPORTED_CODEC",
    });
    expect(validateSource(metadata({ codec: null }))).toMatchObject({
      ok: false,
      code: "UNSUPPORTED_CODEC",
    });
  });

  it("rejects HDR and 10-bit sources", () => {
    expect(validateSource(metadata({ isHdr: true }))).toMatchObject({
      ok: false,
      code: "HDR_UNSUPPORTED",
    });
    expect(validateSource(metadata({ bitDepth: 10 }))).toMatchObject({
      ok: false,
      code: "HDR_UNSUPPORTED",
    });
  });

  it("fails closed when color metadata is unknown", () => {
    expect(validateSource(metadata({ isHdr: null }))).toMatchObject({
      ok: false,
      code: "COLOR_UNKNOWN",
    });
    expect(
      validateSource(metadata({ codec: "hevc", bitDepth: null })),
    ).toMatchObject({ ok: false, code: "COLOR_UNKNOWN" });
    // H.264 V1 is always 8-bit, so a missing depth is safe there.
    expect(validateSource(metadata({ bitDepth: null }))).toEqual({ ok: true });
  });
});

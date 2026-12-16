/**
 * Export composition and drawing (VC1.6, spec §10).
 *
 * `buildComposition` models the original/music/voice tracks per §10.1.
 * Phase 1 exported silent (`SILENT_AUDIO`); VC3.3 passes the draft audio and
 * only enables the audio encoder options when at least one track is audible.
 *
 * The draw function is pure: it never captures React state or Skia objects.
 * Preview and export share the same overlay draw pass (VC2.1/VC2.2).
 */

import {
  configureVideoMemory,
  drawVideoFrame,
  type ExportOptions,
  type FrameDrawer,
  type VideoComposition,
  type VideoCompositionItem,
} from "react-native-skia-webgpu-video";

import type { SharedValue } from "react-native-reanimated";

import type {
  VideoDraftAudio,
  VideoDraftOverlays,
  VideoDraftTrim,
  VideoFit,
} from "../types";
import { MUSIC_MAX_LOOPS, VIDEO_MULTITRACK_AUDIO } from "./audio-config";
import { VideoComposerError } from "./errors";
import { VIDEO_LIMITS } from "./limits";
import {
  drawOverlays,
  type OverlayDrawResources,
} from "./overlay-renderer";
import { trimDurationMs } from "./trim";

export const EXPORT_WIDTH = 1080;
export const EXPORT_HEIGHT = 1920;
export const EXPORT_FRAME_RATE = 30;
export const EXPORT_BIT_RATE = 8_000_000;
export const EXPORT_AUDIO_BIT_RATE = 128_000;
export const EXPORT_AUDIO_SAMPLE_RATE = 44_100;
export const EXPORT_AUDIO_CHANNEL_COUNT = 2;
export const EXPORT_COVER_QUALITY = 0.85;
export const EXPORT_COVER_MAX_BYTES = 500 * 1024;
export const EXPORT_MAX_LONG_SIDE = 1920;

/** Explicit silent input for muted previews and the VC1.6 export tests. */
export const SILENT_AUDIO: VideoDraftAudio = {
  originalVolume: 0,
  music: null,
  voice: null,
};

/**
 * Applies the local `VIDEO_MULTITRACK_AUDIO` kill switch. When the gate fails,
 * original audio still ships but music/voice are excluded from preview/export.
 */
export function resolveExportAudio(audio: VideoDraftAudio): VideoDraftAudio {
  if (VIDEO_MULTITRACK_AUDIO) return audio;
  return {
    originalVolume: audio.originalVolume,
    music: null,
    voice: null,
  };
}

/** True when at least one track would produce audible output (§8.4). */
export function hasAudibleAudio(audio: VideoDraftAudio): boolean {
  const resolved = resolveExportAudio(audio);
  if (resolved.originalVolume > 0) return true;
  if ((resolved.music?.volume ?? 0) > 0 && (resolved.music?.durationMs ?? 0) > 0) {
    return true;
  }
  if ((resolved.voice?.volume ?? 0) > 0 && (resolved.voice?.durationMs ?? 0) > 0) {
    return true;
  }
  return false;
}

const EPSILON = 1e-3;

export type CompositionInput = {
  sourcePath: string;
  trim: VideoDraftTrim;
  audio: VideoDraftAudio;
  /** Decoder cap. Preview uses the tier cap; export defaults to 1920. */
  maxLongSide?: number;
};

function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 0;
  return Math.min(1, Math.max(0, volume));
}

export function buildComposition({
  sourcePath,
  trim,
  audio: rawAudio,
  maxLongSide = EXPORT_MAX_LONG_SIDE,
}: CompositionInput): VideoComposition {
  const audio = resolveExportAudio(rawAudio);
  const duration = trimDurationMs(trim) / 1000;
  if (!(duration > 0)) {
    throw new VideoComposerError("EXPORT_FAILED", "Trim window is empty");
  }

  const items: VideoCompositionItem[] = [
    {
      id: "main",
      kind: "video",
      path: sourcePath,
      compositionStartTime: 0,
      startTime: trim.startMs / 1000,
      duration,
      maxLongSide,
      audio:
        audio.originalVolume > 0
          ? { volume: clampVolume(audio.originalVolume) }
          : false,
    },
  ];

  const music = audio.music;
  if (music && music.volume > 0 && music.durationMs > 0) {
    const musicDuration = music.durationMs / 1000;
    const volume = clampVolume(music.volume);
    let remaining = duration;
    let index = 0;
    while (remaining > EPSILON && index < MUSIC_MAX_LOOPS) {
      const itemDuration = Math.min(musicDuration, remaining);
      items.push({
        id: `music-${index}`,
        kind: "audio",
        path: music.path,
        compositionStartTime: duration - remaining,
        startTime: 0,
        duration: itemDuration,
        volume,
      });
      remaining -= itemDuration;
      index += 1;
    }
  }

  const voice = audio.voice;
  if (voice && voice.volume > 0 && voice.durationMs > 0) {
    const voiceDuration = Math.min(voice.durationMs / 1000, duration);
    if (voiceDuration > EPSILON) {
      items.push({
        id: "voice",
        kind: "audio",
        path: voice.path,
        compositionStartTime: 0,
        startTime: 0,
        duration: voiceDuration,
        volume: clampVolume(voice.volume),
      });
    }
  }

  return {
    duration,
    framePixelFormat: "yuv",
    lazyDecoders: true,
    items,
  };
}

export type OverlayFrameSnapshot = {
  overlays: VideoDraftOverlays;
  resources: OverlayDrawResources;
};

function drawBaseFrame(
  canvas: Parameters<FrameDrawer>[0]["canvas"],
  frames: Parameters<FrameDrawer>[0]["frames"],
  width: number,
  height: number,
  fit: VideoFit,
  mirror = false,
): void {
  "worklet";
  // Opaque black fill; kept allocation-light and free of Skia host objects.
  canvas.clear(new Float32Array([0, 0, 0, 1]));
  const frame = frames.main;
  if (frame) {
    if (mirror) {
      // Front camera: the OS preview is mirrored but the recorded file is
      // not. Flip only the video layer (overlays stay as placed) so the
      // editor preview and the exported MP4 match what was recorded.
      canvas.save();
      canvas.translate(width, 0);
      canvas.scale(-1, 1);
      drawVideoFrame(canvas, frame, { x: 0, y: 0, width, height }, { fit });
      canvas.restore();
    } else {
      drawVideoFrame(canvas, frame, { x: 0, y: 0, width, height }, { fit });
    }
  }
}

/**
 * Pure frame drawer: black canvas, the main video with the selected fit, then
 * the overlay pass. Export passes a plain JSON snapshot + prebuilt resources.
 */
export function createDrawFrame(
  fit: VideoFit,
  overlay?: OverlayFrameSnapshot | null,
  mirror = false,
): FrameDrawer {
  return ({ canvas, frames, width, height }) => {
    "worklet";
    drawBaseFrame(canvas, frames, width, height, fit, mirror);
    if (overlay) {
      drawOverlays(canvas, overlay.overlays, overlay.resources, width, height);
    }
  };
}

/**
 * Preview drawer: reads the live overlay SharedValue so gestures redraw at
 * vsync without rebuilding paragraphs or touching React state.
 */
export function createPreviewDrawFrame(options: {
  fit: VideoFit;
  resources: OverlayDrawResources;
  liveOverlays: SharedValue<VideoDraftOverlays>;
  mirror?: boolean;
}): FrameDrawer {
  const { fit, resources, liveOverlays, mirror = false } = options;
  return ({ canvas, frames, width, height }) => {
    "worklet";
    drawBaseFrame(canvas, frames, width, height, fit, mirror);
    drawOverlays(canvas, liveOverlays.value, resources, width, height);
  };
}

export type ExportSize = { width: number; height: number };

function toEven(value: number): number {
  const rounded = Math.round(value);
  if (rounded <= 2) return 2;
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

/**
 * Giữ tỉ lệ gốc của video.
 *
 * Trả về kích thước export vừa trong khung 1080×1920, cạnh dài tối đa 1920,
 * không upscale (nguồn nhỏ giữ nguyên điểm ảnh). Nền đen lấp khoảng trống
 * khi preview/container là 9:16 (`fit: "contain"` + `canvas.clear` đen).
 * Rotation 90/270 được quy về kích thước upright trước khi tính.
 */
export function resolveExportSize(
  sourceWidth: number,
  sourceHeight: number,
  rotationDegrees: number = 0,
): ExportSize {
  const upright = rotationDegrees === 90 || rotationDegrees === 270;
  const w = upright ? sourceHeight : sourceWidth;
  const h = upright ? sourceWidth : sourceHeight;
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return { width: EXPORT_WIDTH, height: EXPORT_HEIGHT };
  }
  const longSide = Math.max(w, h);
  const scale =
    longSide > EXPORT_MAX_LONG_SIDE ? EXPORT_MAX_LONG_SIDE / longSide : 1;
  const width = toEven(w * scale);
  const height = toEven(h * scale);
  return { width, height };
}

export function buildExportOptions(
  outPath: string,
  includeAudio: boolean,
  width: number = EXPORT_WIDTH,
  height: number = EXPORT_HEIGHT,
): ExportOptions {
  return {
    outPath,
    width,
    height,
    frameRate: EXPORT_FRAME_RATE,
    bitRate: EXPORT_BIT_RATE,
    codec: "h264",
    ...(includeAudio
      ? {
          audioBitRate: EXPORT_AUDIO_BIT_RATE,
          audioSampleRate: EXPORT_AUDIO_SAMPLE_RATE,
          audioChannelCount: EXPORT_AUDIO_CHANNEL_COUNT,
        }
      : {}),
  };
}

/** Engine only accepts local paths; strip the `file://` scheme. */
export function toEnginePath(uri: string): string {
  if (!uri.startsWith("file://")) return uri;
  return decodeURIComponent(uri.slice("file://".length));
}

/** Spec §14.1 memory tiers for engine-owned video resources. */
export function resolveVideoMemoryBudget(totalMemory: number | null): number {
  const sixGb = 6 * 1024 ** 3;
  const fourGb = 4 * 1024 ** 3;
  if (totalMemory == null) return 192 * 1024 * 1024;
  if (totalMemory >= sixGb) return 256 * 1024 * 1024;
  if (totalMemory >= fourGb) return 192 * 1024 * 1024;
  return 128 * 1024 * 1024;
}

/** Spec §14.1 preview decode cap; export always decodes at 1920. */
export function resolvePreviewMaxLongSide(totalMemory: number | null): number {
  if (totalMemory != null && totalMemory < 4 * 1024 ** 3) return 960;
  return 1280;
}

let memoryConfigured = false;

/**
 * Configure the engine budget once per JS runtime. Preview and export share
 * the same engine process, so the first caller wins (spec §14.1).
 */
export function ensureVideoMemoryConfigured(totalMemory: number | null): void {
  if (memoryConfigured) return;
  configureVideoMemory({ maxBytes: resolveVideoMemoryBudget(totalMemory) });
  memoryConfigured = true;
}

/** Test seam: clears the once-per-runtime memory configuration flag. */
export function resetVideoMemoryConfigurationForTests(): void {
  memoryConfigured = false;
}

export function assertExportFileSize(fileSize: number): void {
  if (!Number.isFinite(fileSize) || fileSize <= 0) {
    throw new VideoComposerError("EXPORT_FAILED", "Exported file is empty");
  }
  if (fileSize > VIDEO_LIMITS.maxExportBytes) {
    throw new VideoComposerError("EXPORT_TOO_LARGE");
  }
}

export type DurationBucket = "<5s" | "5–15s" | "15–30s" | "30–60s";

export function durationBucket(durationMs: number): DurationBucket {
  if (durationMs < 5_000) return "<5s";
  if (durationMs < 15_000) return "5–15s";
  if (durationMs < 30_000) return "15–30s";
  return "30–60s";
}

export type ElapsedBucket = "<30s" | "30–60s" | "60–120s" | ">120s";

export function elapsedBucket(elapsedMs: number): ElapsedBucket {
  if (elapsedMs < 30_000) return "<30s";
  if (elapsedMs < 60_000) return "30–60s";
  if (elapsedMs < 120_000) return "60–120s";
  return ">120s";
}

export type SizeBucket = "<10MB" | "10–30MB" | "30–60MB" | ">60MB";

export function sizeBucket(bytes: number): SizeBucket {
  const tenMb = 10 * 1024 * 1024;
  const thirtyMb = 30 * 1024 * 1024;
  const sixtyMb = 60 * 1024 * 1024;
  if (bytes < tenMb) return "<10MB";
  if (bytes < thirtyMb) return "10–30MB";
  if (bytes < sixtyMb) return "30–60MB";
  return ">60MB";
}

export type ResolutionBucket = "≤480p" | "480–720p" | "720–1080p" | ">1080p";

/** Coarse source-resolution bucket for `video_source_selected` (§17). */
export function resolutionBucket(width: number, height: number): ResolutionBucket {
  const shortSide = Math.min(width, height);
  if (shortSide <= 480) return "≤480p";
  if (shortSide <= 720) return "480–720p";
  if (shortSide <= 1080) return "720–1080p";
  return ">1080p";
}

export type AgeBucket = "<1h" | "1–24h" | "1–7d" | ">7d";

/** Coarse draft-age bucket for `video_draft_resumed` (§17). */
export function ageBucket(createdAtMs: number, nowMs: number = Date.now()): AgeBucket {
  const age = Math.max(0, nowMs - createdAtMs);
  if (age < 3_600_000) return "<1h";
  if (age < 86_400_000) return "1–24h";
  if (age < 7 * 86_400_000) return "1–7d";
  return ">7d";
}

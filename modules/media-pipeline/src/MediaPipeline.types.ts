// Shared shapes for the MediaPipeline native module.
// The native side (Swift/Kotlin) must return exactly this; `video-info.ts`
// in `src/shared/media` sanitizes anything unexpected at runtime.

export type VideoRotation = 0 | 90 | 180 | 270;

export type VideoMetadata = {
  width: number;
  height: number;
  /** Duration in milliseconds. */
  durationMs: number;
  /** Bytes, or null when the provider does not report it. */
  fileSize: number | null;
  /** Clockwise rotation needed to display the frame upright. */
  rotationDegrees: VideoRotation;
  /** Normalized codec name (`h264`, `hevc`, …) or null when unknown. */
  codec: string | null;
  /** 8 / 10 when the platform reports it, otherwise null. */
  bitDepth: 8 | 10 | null;
  /** true/false when detectable, null when the platform cannot tell. */
  isHdr: boolean | null;
  hasAudio: boolean;
};

export type GenerateThumbnailOptions = {
  inputPath: string;
  timeMs: number;
  outputPath: string;
  maxWidth: number;
  maxHeight: number;
  /** 0..1, mapped to JPEG quality. */
  quality: number;
};

export type GeneratedThumbnail = {
  width: number;
  height: number;
  fileSize: number;
};

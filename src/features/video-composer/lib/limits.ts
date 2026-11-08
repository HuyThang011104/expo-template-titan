/**
 * Shared limits from `docs/spec/video-composer.md` §6.3, §7.2, §9.5 and §10.
 * UI must block at these values and keep the previous state.
 */

export const VIDEO_LIMITS = {
  maxTextLayers: 20,
  maxStickerLayers: 20,
  maxDrawingStrokes: 100,
  maxPointsPerStroke: 2_000,
  maxTotalPoints: 50_000,
  maxTextLength: 200,
  maxDraftJsonBytes: 4 * 1024 * 1024,
  undoDepth: 50,
  maxDrafts: 20,
  minSourceDurationMs: 1_000,
  maxSourceDurationMs: 600_000,
  maxSourceFileBytes: 500 * 1024 * 1024,
  minSourceShortSide: 480,
  maxSourceLongSide: 4_096,
  minTrimDurationMs: 1_000,
  maxTrimDurationMs: 60_000,
  maxCaptionLength: 280,
  maxExportBytes: 100 * 1024 * 1024,
} as const;

export type VideoLimits = typeof VIDEO_LIMITS;

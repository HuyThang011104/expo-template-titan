/**
 * Video composer domain model.
 *
 * These shapes mirror the persisted draft JSON (`schemaVersion: 1`) in
 * `docs/spec/video-composer.md` §9.2 / Appendix A. Overlay geometry is
 * normalized (0..1) and never holds Skia objects.
 */

export type VideoComposerMode = "capture" | "library";

export type VideoComposerParams = {
  draftId?: string;
  mode?: VideoComposerMode;
};

export type VideoDraftLastStep = "edit" | "publish";

export type VideoRotationDegrees = 0 | 90 | 180 | 270;

export type VideoBitDepth = 8 | 10;

export type VideoDraftSource = {
  path: string;
  mimeType: string;
  width: number;
  height: number;
  durationMs: number;
  fileSize: number;
  rotationDegrees: VideoRotationDegrees;
  codec: string | null;
  bitDepth: VideoBitDepth | null;
  isHdr: boolean | null;
  hasAudio: boolean;
  /**
   * True when the source was recorded with the front camera. The OS camera
   * preview is mirrored but the recorded file is not, so the export/preview
   * pipeline must flip horizontally once to keep WYSIWYG. Library imports
   * are never mirrored. Optional for drafts written before the fix;
   * absent means `false`.
   */
  mirror?: boolean;
};

export type VideoDraftTrim = {
  startMs: number;
  endMs: number;
};

export type VideoDraftCover = {
  timeMs: number;
  /** User picked this frame; `false` means the Stream thumbnail (system frame). */
  custom: boolean;
};

export type VideoFit = "cover" | "contain";

export type VideoTextFont = "sans" | "serif" | "mono";

export type VideoTextAlign = "left" | "center" | "right";

export type OverlayBase = {
  id: string;
  /** Layer center, normalized 0..1. */
  x: number;
  y: number;
  /** 0.2..4. */
  scale: number;
  /** Degrees. */
  rotation: number;
  /** 0..1. */
  opacity: number;
  z: number;
};

export type VideoTextOverlay = OverlayBase & {
  kind: "text";
  text: string;
  font: VideoTextFont;
  /** Fraction of `min(width, height)`, e.g. 0.06. */
  "fontSize": number;
  color: string;
  align: VideoTextAlign;
  background: boolean;
  backgroundColor: string;
  /** P1 TikTok-lite: stroke outline around glyphs (Skia shadows). */
  outline: boolean;
  outlineColor: string;
};

export type VideoStickerOverlay = OverlayBase & {
  kind: "sticker";
  stickerId: string;
  /** Fraction of `min(width, height)`. */
  size: number;
};

export type VideoDrawingPoint = {
  x: number;
  y: number;
};

export type VideoDrawingStroke = {
  points: VideoDrawingPoint[];
};

export type VideoDrawing = {
  kind: "drawing";
  z: number;
  color: string;
  /** Fraction of `min(width, height)`. */
  width: number;
  strokes: VideoDrawingStroke[];
};

export type VideoDraftOverlays = {
  text: VideoTextOverlay[];
  stickers: VideoStickerOverlay[];
  drawing: VideoDrawing | null;
};

export type VideoDraftMusic = {
  trackId: string;
  name: string;
  path: string;
  durationMs: number;
  volume: number;
};

export type VideoDraftVoice = {
  path: string;
  durationMs: number;
  volume: number;
};

export type VideoDraftAudio = {
  originalVolume: number;
  music: VideoDraftMusic | null;
  voice: VideoDraftVoice | null;
};

export type VideoExportStatus =
  | "not_exported"
  | "exporting"
  | "ready"
  | "stale"
  | "failed";

export type VideoDraftExport = {
  status: VideoExportStatus;
  path: string;
  width: number;
  height: number;
  durationMs: number;
  fileSize: number;
  createdAt: string;
  errorCode: string | null;
};

export type VideoDraftUploadStatus =
  | "initialized"
  | "uploaded"
  | "processing"
  | "ready";

/**
 * Persisted direct-to-Stream upload session so a retry only repeats the failed
 * step (`initialized` → PUT, `uploaded` → notify, `processing` → poll,
 * `ready` → create post).
 */
export type VideoDraftUpload = {
  mediaId: string;
  uploadUrl: string;
  expiresAt: string;
  status: VideoDraftUploadStatus;
};

export type VideoDraftUploadPatch = {
  coverMediaId?: string | null;
  upload?: VideoDraftUpload | null;
};

export type VideoDraft = {
  schemaVersion: 1;
  id: string;
  userId: string;
  clientPostId: string;
  createdAt: string;
  updatedAt: string;
  lastStep: VideoDraftLastStep;
  source: VideoDraftSource;
  trim: VideoDraftTrim;
  cover: VideoDraftCover;
  fit: VideoFit;
  overlays: VideoDraftOverlays;
  audio: VideoDraftAudio;
  caption: string;
  export: VideoDraftExport | null;
  /** Confirmed cover image media id; `null` means use the Stream thumbnail. */
  coverMediaId: string | null;
  /** Video upload session, persisted for retry/resume. */
  upload: VideoDraftUpload | null;
};

/** Index summary stored once per user (`videoDrafts.<userKey>`). */
export type VideoDraftIndexEntry = {
  id: string;
  updatedAt: string;
  durationMs: number;
  coverPath: string | null;
  captionPreview: string;
  exportStatus: VideoExportStatus;
};

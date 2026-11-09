/**
 * Typed errors for video composer persistence and media operations.
 * Callers branch on `code`; messages are safe to show as banners.
 */

export type VideoComposerErrorCode =
  | "DRAFT_NOT_FOUND"
  | "DRAFT_INVALID"
  | "DRAFT_VERSION_UNSUPPORTED"
  | "DRAFT_LIMIT_REACHED"
  | "DRAFT_TOO_LARGE"
  | "DRAFT_SAVE_FAILED"
  | "STORAGE_LOW"
  | "EXPORT_BUSY"
  | "EXPORT_CANCELLED"
  | "EXPORT_INTERRUPTED"
  | "EXPORT_FAILED"
  | "EXPORT_MEMORY"
  | "EXPORT_TOO_LARGE"
  | "COVER_FAILED"
  | "MUSIC_COPY_FAILED"
  | "VOICE_RECORD_FAILED"
  | "VOICE_PERMISSION_DENIED"
  | "VOICE_TOO_SHORT";

const DEFAULT_MESSAGES: Record<VideoComposerErrorCode, string> = {
  DRAFT_NOT_FOUND: "Draft not found",
  DRAFT_INVALID: "Draft data is invalid",
  DRAFT_VERSION_UNSUPPORTED: "This draft needs a newer app version",
  DRAFT_LIMIT_REACHED: "You can keep up to 20 video drafts",
  DRAFT_TOO_LARGE: "Draft data is too large to save",
  DRAFT_SAVE_FAILED: "Couldn't save draft",
  STORAGE_LOW: "Not enough free storage to export",
  EXPORT_BUSY: "An export is already running",
  EXPORT_CANCELLED: "Export cancelled",
  EXPORT_INTERRUPTED: "Export stopped. Continue when you return.",
  EXPORT_FAILED: "Couldn't export video",
  EXPORT_MEMORY: "Not enough memory to finish the export",
  EXPORT_TOO_LARGE: "Exported video is too large",
  COVER_FAILED: "Couldn't create the cover image",
  MUSIC_COPY_FAILED: "Couldn't add that music track",
  VOICE_RECORD_FAILED: "Couldn't save the voice-over",
  VOICE_PERMISSION_DENIED: "Microphone access is needed to record",
  VOICE_TOO_SHORT: "Voice-over is too short",
};

export class VideoComposerError extends Error {
  readonly code: VideoComposerErrorCode;

  constructor(code: VideoComposerErrorCode, message?: string) {
    super(message ?? DEFAULT_MESSAGES[code]);
    this.name = "VideoComposerError";
    this.code = code;
  }
}

export function isVideoComposerError(
  error: unknown,
): error is VideoComposerError {
  return error instanceof VideoComposerError;
}

/**
 * Normalize an unknown failure into a typed error. A typed error always wins
 * so callers keep codes such as `DRAFT_VERSION_UNSUPPORTED`.
 */
export function asVideoComposerError(
  error: unknown,
  fallbackCode: VideoComposerErrorCode,
  fallbackMessage?: string,
): VideoComposerError {
  if (isVideoComposerError(error)) return error;
  if (fallbackMessage) return new VideoComposerError(fallbackCode, fallbackMessage);
  const message =
    error instanceof Error && error.message.length > 0
      ? error.message
      : DEFAULT_MESSAGES[fallbackCode];
  return new VideoComposerError(fallbackCode, message);
}

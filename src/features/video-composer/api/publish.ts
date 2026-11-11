/**
 * Video publish orchestration (VC4.1, spec §11).
 *
 * Order is cover → video → post (spec §11.1): the small cover fails fast, and
 * a failed video leaves only a cheap orphan cover (server TTL 24h). The video
 * upload never auto-retries; Retry is a user action that reuses the draft's
 * `clientPostId` so the server can dedupe. Errors are normalized to a typed
 * `PublishError` so the publish screen can show a message and a retry affordance.
 */

import {
  createVideoPostRemote,
  parseCreateVideoPostInput,
  type Post,
} from "@/entities/post";
import { isApiError } from "@/shared/api/errors";
import {
  confirmImage,
  initVideo,
  isMediaError,
  notifyUploaded,
  pollUntilReady,
  presignImage,
  putImage,
  putToUploadUrl,
} from "@/shared/media";

import { EXPORT_HEIGHT, EXPORT_WIDTH, hasAudibleAudio } from "../lib/composition";
import type { VideoDraft } from "../types";

export type PublishStage = "cover" | "video" | "post";

export type PublishErrorCode =
  | "AUTH"
  | "FORBIDDEN"
  | "TOO_LARGE"
  | "UNSUPPORTED_FORMAT"
  | "INVALID_METADATA"
  | "RATE_LIMITED"
  | "SERVER"
  | "NETWORK"
  | "TIMEOUT"
  | "PARSE"
  | "ABORTED"
  | "FAILED";

type PublishErrorOptions = {
  retryable?: boolean;
  httpStatus?: number | null;
  stage?: PublishStage;
  message?: string;
};

const DEFAULT_MESSAGES: Record<PublishErrorCode, string> = {
  AUTH: "Session expired. Sign in and try again.",
  FORBIDDEN: "You're not allowed to publish this video.",
  TOO_LARGE: "Video is too large. Trim it and try again.",
  UNSUPPORTED_FORMAT: "This video format isn't supported.",
  INVALID_METADATA: "The video details are invalid.",
  RATE_LIMITED: "Too many attempts. Try again shortly.",
  SERVER: "Server error. Try again.",
  NETWORK: "Connection lost. Try again when you're online.",
  TIMEOUT: "The request timed out. Try again.",
  PARSE: "The server returned an unexpected response.",
  ABORTED: "Publishing stopped. Continue when you return.",
  FAILED: "Couldn't publish the video. Try again.",
};

export class PublishError extends Error {
  readonly code: PublishErrorCode;
  readonly retryable: boolean;
  readonly httpStatus: number | null;
  readonly stage: PublishStage;

  constructor(code: PublishErrorCode, options: PublishErrorOptions = {}) {
    super(options.message ?? DEFAULT_MESSAGES[code]);
    this.name = "PublishError";
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.httpStatus = options.httpStatus ?? null;
    this.stage = options.stage ?? "post";
  }
}

export function isPublishError(error: unknown): error is PublishError {
  return error instanceof PublishError;
}

/** Normalize any upload/post failure into a typed, UI-safe error (§11.5). */
export function mapPublishError(
  error: unknown,
  stage: PublishStage,
): PublishError {
  if (isPublishError(error)) return error;

  if (isMediaError(error)) {
    if (error.code === "UPLOAD_EXPIRED") {
      return new PublishError("FAILED", {
        retryable: true,
        stage,
        message: "Upload link expired. Tap Post to start the upload again.",
      });
    }
    if (error.code === "PROCESSING_TIMEOUT") {
      return new PublishError("TIMEOUT", {
        retryable: true,
        stage,
        message: "Video processing timed out. Retry in a moment.",
      });
    }
    if (error.code === "SOFT_DELETED") {
      return new PublishError("FAILED", {
        retryable: false,
        stage,
        message: "This video is no longer available. Record it again.",
      });
    }
    if (error.reason === "VIDEO_TOO_LONG") {
      return new PublishError("TOO_LARGE", {
        retryable: false,
        stage,
        message: DEFAULT_MESSAGES.TOO_LARGE,
      });
    }
    return new PublishError("SERVER", { retryable: true, stage });
  }

  if (isApiError(error)) {
    if (error.code === "ABORTED") {
      return new PublishError("ABORTED", { retryable: false, stage });
    }
    if (error.code === "NETWORK") {
      return new PublishError("NETWORK", { retryable: true, stage });
    }
    if (error.code === "TIMEOUT") {
      return new PublishError("TIMEOUT", { retryable: true, stage });
    }
    if (error.code === "PARSE") {
      return new PublishError("PARSE", { retryable: true, stage });
    }
    if (error.code === "UNAUTHORIZED") {
      return new PublishError("AUTH", {
        retryable: false,
        httpStatus: 401,
        stage,
      });
    }

    const status = error.status;
    if (status === 401) {
      return new PublishError("AUTH", {
        retryable: false,
        httpStatus: status,
        stage,
      });
    }
    if (status === 403) {
      return new PublishError("FORBIDDEN", {
        retryable: false,
        httpStatus: status,
        stage,
      });
    }
    if (status === 413) {
      return new PublishError("TOO_LARGE", {
        retryable: false,
        httpStatus: status,
        stage,
      });
    }
    if (status === 415) {
      return new PublishError("UNSUPPORTED_FORMAT", {
        retryable: false,
        httpStatus: status,
        stage,
      });
    }
    if (status === 422) {
      return new PublishError("INVALID_METADATA", {
        retryable: false,
        httpStatus: status,
        stage,
      });
    }
    if (status === 429) {
      return new PublishError("RATE_LIMITED", {
        retryable: true,
        httpStatus: status,
        stage,
      });
    }
    if (status !== null && status >= 500) {
      return new PublishError("SERVER", {
        retryable: true,
        httpStatus: status,
        stage,
      });
    }
    return new PublishError("FAILED", {
      retryable: true,
      httpStatus: status,
      stage,
    });
  }

  return new PublishError("FAILED", { retryable: true, stage });
}

export type PublishDraftVideoInput = {
  draft: VideoDraft;
  /** Rendered MP4 path (`draft.export.path`). */
  exportPath: string;
  /** JPEG cover path inside the draft folder. */
  coverPath: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
};

/**
 * Upload cover + MP4 and create the post. Throws `PublishError` for every
 * failure, including an invalid response after one post-parse retry.
 */
export async function publishVideoDraft(
  input: PublishDraftVideoInput,
): Promise<Post> {
  const { draft, exportPath, coverPath, fetchImpl, signal } = input;
  const durationMs = draft.trim.endMs - draft.trim.startMs;
  const hasAudio = hasAudibleAudio(draft.audio);
  const request = { fetchImpl, signal };

  let coverMediaId: string;
  try {
    const presign = await presignImage(
      {
        mimeType: "image/jpeg",
        ownerType: "USER",
        ownerId: draft.userId,
      },
      { ...request, timeoutMs: 60_000 },
    );
    await putImage({
      fileUri: coverPath,
      uploadUrl: presign.uploadUrl,
      headers: presign.headers,
      expiresAt: presign.expiresAt,
      signal,
    });
    const confirmed = await confirmImage(presign.mediaId, {
      ...request,
      timeoutMs: 60_000,
    });
    coverMediaId = confirmed.mediaId;
  } catch (error) {
    throw mapPublishError(error, "cover");
  }

  let videoMediaId: string;
  try {
    const init = await initVideo({ mimeType: "video/mp4" }, request);
    await putToUploadUrl({
      fileUri: exportPath,
      uploadUrl: init.uploadUrl,
      expiresAt: init.expiresAt,
      signal,
    });
    await notifyUploaded(init.mediaId, request);
    const ready = await pollUntilReady(init.mediaId, {
      ...request,
      timeoutMs: 5 * 60_000,
    });
    videoMediaId = ready.mediaId;
  } catch (error) {
    throw mapPublishError(error, "video");
  }

  const parsed = parseCreateVideoPostInput({
    body: draft.caption,
    videoMediaId,
    coverMediaId,
    durationMs,
    width: EXPORT_WIDTH,
    height: EXPORT_HEIGHT,
    hasAudio,
  });
  if (!parsed) {
    throw new PublishError("INVALID_METADATA", {
      retryable: false,
      stage: "post",
    });
  }

  // PARSE gets one retry (spec §11.5); the same Idempotency-Key prevents a
  // duplicate when the first attempt actually reached the server.
  let lastError: PublishError | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const post = await createVideoPostRemote(parsed, {
        idempotencyKey: draft.clientPostId,
        ...request,
        timeoutMs: 30_000,
      });
      if (post) return post;
      lastError = new PublishError("PARSE", { retryable: true, stage: "post" });
    } catch (error) {
      const mapped = mapPublishError(error, "post");
      throw mapped;
    }
  }
  throw lastError ?? new PublishError("FAILED", { stage: "post" });
}

/**
 * Video publish orchestration (P2, spec §5).
 *
 * Order is cover → video → post: the small cover fails fast, and a failed
 * video leaves only a cheap orphan cover (server TTL 24h). Upload stages are
 * checkpointed to the draft so Retry only repeats the failed step:
 * initialized → PUT, uploaded → notify, processing → poll, ready → create post.
 * The video PUT never auto-retries and `clientRequestId` makes create-post
 * retries idempotent. Errors are normalized to a typed `PublishError` so the
 * publish screen can show a message and a retry affordance.
 */

import {
  createContentPostRemote,
  fetchPost,
  parseCreateContentPostRequest,
  type CreateContentPostRequest,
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
import { logger } from "@/shared/observability/logger";

import type {
  VideoDraft,
  VideoDraftUpload,
  VideoDraftUploadPatch,
} from "../types";

export type PublishStage = "cover" | "video" | "post";

export type PublishProgressStage = "cover" | "upload" | "processing" | "post";

export type PublishProgress = {
  stage: PublishProgressStage;
  /** 0-100; the export pass owns 0-90, publish owns 90-100. */
  percent: number;
};

export type PublishResult = {
  postId: string;
  /** `null` when create succeeded but the post hydrate failed. */
  post: Post | null;
};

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
  retryAfterSeconds?: number | null;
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
  readonly retryAfterSeconds: number | null;
  readonly stage: PublishStage;

  constructor(code: PublishErrorCode, options: PublishErrorOptions = {}) {
    super(options.message ?? DEFAULT_MESSAGES[code]);
    this.name = "PublishError";
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.httpStatus = options.httpStatus ?? null;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
    this.stage = options.stage ?? "post";
  }
}

export function isPublishError(error: unknown): error is PublishError {
  return error instanceof PublishError;
}

/** Normalize any upload/post failure into a typed, UI-safe error (spec §5.3). */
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
        retryAfterSeconds: error.retryAfterSeconds,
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
  /** Rendered MP4 path (`draft.export.path`). Not read when the video is READY. */
  exportPath: string;
  /** JPEG cover path inside the draft folder; omitted = Stream thumbnail. */
  coverPath?: string | null;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  onProgress?: (progress: PublishProgress) => void;
  onCheckpoint?: (patch: VideoDraftUploadPatch) => unknown;
};

function isUploadExpired(upload: VideoDraftUpload): boolean {
  const expiresAt = Date.parse(upload.expiresAt);
  return !Number.isFinite(expiresAt) || expiresAt <= Date.now();
}

function shouldClearUploadSession(error: unknown): boolean {
  return (
    isMediaError(error) &&
    (error.code === "PROCESSING_FAILED" || error.code === "SOFT_DELETED")
  );
}

async function uploadVideoSession(
  draft: VideoDraft,
  exportPath: string,
  input: Pick<
    PublishDraftVideoInput,
    "fetchImpl" | "signal" | "onProgress" | "onCheckpoint"
  >,
): Promise<VideoDraftUpload> {
  const { fetchImpl, signal, onProgress, onCheckpoint } = input;
  const request = { fetchImpl, signal };
  let upload = draft.upload;

  if (!upload || isUploadExpired(upload)) {
    if (upload) {
      upload = null;
      await onCheckpoint?.({ upload: null });
    }
    const init = await initVideo({ mimeType: "video/mp4" }, request);
    upload = {
      mediaId: init.mediaId,
      uploadUrl: init.uploadUrl,
      expiresAt: init.expiresAt,
      status: "initialized",
    };
    await onCheckpoint?.({ upload });
  }

  if (upload.status === "initialized") {
    onProgress?.({ stage: "upload", percent: 90 });
    await putToUploadUrl({
      fileUri: exportPath,
      uploadUrl: upload.uploadUrl,
      expiresAt: upload.expiresAt,
      onProgress: ({ bytesSent, totalBytes }) => {
        if (totalBytes <= 0) return;
        onProgress?.({
          stage: "upload",
          percent: 90 + (bytesSent / totalBytes) * 7,
        });
      },
      signal,
    });
    upload = { ...upload, status: "uploaded" };
    await onCheckpoint?.({ upload });
  }

  if (upload.status === "uploaded") {
    onProgress?.({ stage: "processing", percent: 97 });
    await notifyUploaded(upload.mediaId, request);
    upload = { ...upload, status: "processing" };
    await onCheckpoint?.({ upload });
  }

  if (upload.status === "processing") {
    try {
      onProgress?.({ stage: "processing", percent: 98 });
      await pollUntilReady(upload.mediaId, {
        ...request,
        timeoutMs: 5 * 60_000,
        onStatus: () => onProgress?.({ stage: "processing", percent: 98 }),
      });
      upload = { ...upload, status: "ready" };
      await onCheckpoint?.({ upload });
      onProgress?.({ stage: "processing", percent: 99 });
      return upload;
    } catch (error) {
      if (shouldClearUploadSession(error)) {
        await onCheckpoint?.({ upload: null });
      }
      throw error;
    }
  }

  return upload;
}

async function uploadCover(
  draft: VideoDraft,
  coverPath: string | null | undefined,
  input: Pick<
    PublishDraftVideoInput,
    "fetchImpl" | "signal" | "onProgress" | "onCheckpoint"
  >,
): Promise<string | null> {
  // System frame (custom cover off) never uploads or reuses a cover.
  const reuseCover = draft.cover.custom ? draft.coverMediaId : null;
  if (reuseCover) return reuseCover;
  if (!coverPath || !draft.cover.custom) return null;

  const { fetchImpl, signal, onProgress, onCheckpoint } = input;
  const request = { fetchImpl, signal };
  onProgress?.({ stage: "cover", percent: 90 });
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
  await onCheckpoint?.({ coverMediaId: confirmed.mediaId });
  return confirmed.mediaId;
}

/**
 * Upload cover + MP4 and create the post. Returns `{ postId }` plus the
 * hydrated post when available; a failed hydrate still means the post was
 * created, so callers invalidate the feed instead of retrying the upload.
 */
export async function publishVideoDraft(
  input: PublishDraftVideoInput,
): Promise<PublishResult> {
  const { draft, exportPath, coverPath, fetchImpl, signal } = input;
  const request = { fetchImpl, signal };

  let coverMediaId: string | null;
  try {
    coverMediaId = await uploadCover(draft, coverPath, input);
  } catch (error) {
    throw mapPublishError(error, "cover");
  }

  let videoMediaId: string;
  try {
    const upload = await uploadVideoSession(draft, exportPath, input);
    videoMediaId = upload.mediaId;
  } catch (error) {
    throw mapPublishError(error, "video");
  }

  const parsed = parseCreateContentPostRequest({
    ownerType: "USER",
    ownerId: draft.userId,
    visibilityScope: "PUBLIC",
    visibilityRefId: null,
    content: draft.caption.trim() || null,
    mediaIds: [videoMediaId],
    ...(coverMediaId ? { coverMediaId } : {}),
    clientRequestId: draft.clientPostId,
    poll: null,
    publishImmediately: true,
  });
  if (!parsed) {
    throw new PublishError("INVALID_METADATA", {
      retryable: false,
      stage: "post",
    });
  }
  const createRequest: CreateContentPostRequest = parsed;

  // A null `postId` means the server response failed local validation; retry
  // once with the same `clientRequestId` so a replay returns the same post.
  let postId: string | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      input.onProgress?.({ stage: "post", percent: 99 });
      postId = await createContentPostRemote(createRequest, {
        ...request,
        timeoutMs: 30_000,
      });
      if (postId) break;
    } catch (error) {
      throw mapPublishError(error, "post");
    }
  }
  if (!postId) {
    throw new PublishError("PARSE", { retryable: true, stage: "post" });
  }

  try {
    const post = await fetchPost(postId, { fetchImpl });
    input.onProgress?.({ stage: "post", percent: 100 });
    return { postId, post };
  } catch {
    // The post exists; the screen shows up after the next feed refresh.
    logger.warn("[video] post hydrate failed", { postId });
    input.onProgress?.({ stage: "post", percent: 100 });
    return { postId, post: null };
  }
}

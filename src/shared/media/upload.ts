/**
 * Multipart media upload. Auth rides on `client` (Bearer + one 401 refresh);
 * one retry on NETWORK/TIMEOUT only, never on HTTP/validation errors.
 *
 * Image upload (`uploadMedia`) keeps the small 10s timeout and network retry.
 * Video upload (`uploadVideoMedia`) uses a 10-minute timeout, appends the
 * duration/size metadata the server stores, and never auto-retries — losing a
 * 100 MB upload twice is worse than asking the user to tap Retry (spec §11.2).
 * No upload progress — RN `fetch` cannot report it; resumable uploads are
 * future work.
 */

import { client } from "../api/client";
import { endpoints } from "../api/endpoints";
import { ApiError, isApiError } from "../api/errors";
import { logger } from "../observability/logger";
import type { PickedMedia } from "./picker";

export type UploadedMedia = {
  mediaId: string;
  url: string;
  kind: string;
};

export type UploadOptions = {
  /** Injected for tests + mocks. Never monkey-patch the global. */
  fetchImpl?: typeof fetch;
  fileFieldName?: string;
  /** Defaults to the client's 10s timeout. */
  timeoutMs?: number;
  /** Caller-owned cancel (see `client.RequestOptions.signal`). */
  signal?: AbortSignal;
};

/** Metadata the video upload endpoint stores alongside the file (spec §11.2). */
export type VideoUploadMetadata = {
  durationMs: number;
  width: number;
  height: number;
  mimeType: string;
  hasAudio: boolean;
};

export type UploadedVideo = {
  mediaId: string;
  url: string;
  kind: "video";
  durationMs: number;
  width: number;
  height: number;
  mimeType: string;
  hasAudio: boolean;
  sizeBytes: number;
};

const VIDEO_UPLOAD_TIMEOUT_MS = 600_000;

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

function fileNameFor(asset: PickedMedia): string {
  const ext = EXTENSIONS[asset.mimeType] ?? "bin";
  return `upload-${Date.now()}.${ext}`;
}

function buildForm(
  asset: PickedMedia,
  fieldName: string,
  extra: Record<string, string> = {},
): FormData {
  const form = new FormData();
  form.append(fieldName, {
    uri: asset.uri,
    name: fileNameFor(asset),
    type: asset.mimeType,
  } as unknown as Blob);
  for (const [key, value] of Object.entries(extra)) {
    form.append(key, value);
  }
  return form;
}

function isRetryable(error: unknown): boolean {
  return isApiError(error) && (error.code === "NETWORK" || error.code === "TIMEOUT");
}

function assertUploaded(data: unknown): UploadedMedia {
  if (
    data !== null &&
    typeof data === "object" &&
    typeof (data as { mediaId?: unknown }).mediaId === "string" &&
    typeof (data as { url?: unknown }).url === "string"
  ) {
    const { mediaId, url, kind } = data as { mediaId: string; url: string; kind?: unknown };
    return { mediaId, url, kind: typeof kind === "string" ? kind : "image" };
  }
  throw new ApiError({
    status: null,
    code: "PARSE",
    url: endpoints.uploadSessions(),
    message: "[media] Invalid upload response",
  });
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function assertUploadedVideo(
  data: unknown,
  metadata: VideoUploadMetadata,
): UploadedVideo {
  if (
    data !== null &&
    typeof data === "object" &&
    typeof (data as { mediaId?: unknown }).mediaId === "string" &&
    typeof (data as { url?: unknown }).url === "string"
  ) {
    const candidate = data as Record<string, unknown>;
    return {
      mediaId: candidate["mediaId"] as string,
      url: candidate["url"] as string,
      kind: "video",
      // Some servers echo less than we sent; fall back to the request values.
      durationMs: numberOr(candidate["durationMs"], metadata.durationMs),
      width: numberOr(candidate["width"], metadata.width),
      height: numberOr(candidate["height"], metadata.height),
      mimeType:
        typeof candidate["mimeType"] === "string"
          ? candidate["mimeType"]
          : metadata.mimeType,
      hasAudio:
        typeof candidate["hasAudio"] === "boolean"
          ? candidate["hasAudio"]
          : metadata.hasAudio,
      sizeBytes: numberOr(candidate["sizeBytes"], 0),
    };
  }
  throw new ApiError({
    status: null,
    code: "PARSE",
    url: endpoints.uploadSessions("video"),
    message: "[media] Invalid video upload response",
  });
}

export async function uploadMedia(
  asset: PickedMedia,
  options: UploadOptions = {},
): Promise<UploadedMedia> {
  const fieldName = options.fileFieldName ?? "file";
  const path = endpoints.uploadSessions(asset.kind);
  const requestOptions = {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
    signal: options.signal,
  };

  try {
    const data = await client.post<unknown>(path, buildForm(asset, fieldName), requestOptions);
    return assertUploaded(data);
  } catch (error) {
    if (!isRetryable(error)) throw error;
    logger.warn("[media] upload retrying after network failure", { code: (error as ApiError).code });
    const data = await client.post<unknown>(path, buildForm(asset, fieldName), requestOptions);
    return assertUploaded(data);
  }
}

/**
 * Upload the rendered MP4 with its metadata. Deliberately no auto-retry: the
 * caller owns Retry so a flaky network cannot re-send a huge file on its own.
 */
export async function uploadVideoMedia(
  asset: PickedMedia,
  metadata: VideoUploadMetadata,
  options: UploadOptions = {},
): Promise<UploadedVideo> {
  const fieldName = options.fileFieldName ?? "file";
  const path = endpoints.uploadSessions("video");
  const form = buildForm(asset, fieldName, {
    durationMs: String(metadata.durationMs),
    width: String(metadata.width),
    height: String(metadata.height),
    mimeType: metadata.mimeType,
    hasAudio: String(metadata.hasAudio),
  });

  const data = await client.post<unknown>(path, form, {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs ?? VIDEO_UPLOAD_TIMEOUT_MS,
    signal: options.signal,
  });
  return assertUploadedVideo(data, metadata);
}

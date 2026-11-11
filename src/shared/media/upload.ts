/**
 * Media upload client (P1).
 *
 * Video goes direct-to-Stream: init → PUT bytes → notify → poll.
 * Cover images use presign → PUT with presigned headers → confirm.
 * The PUT never carries the app Bearer token and never auto-retries.
 *
 * Legacy `uploadMedia` (multipart images) stays for composer/chat until the
 * image surfaces move to the presign contract.
 */

import { client, endpoints, unwrapData } from "../api";
import { ApiError, isApiError } from "../api/errors";
import { logger } from "../observability/logger";
import type { PickedMedia } from "./picker";

export type MediaStatus =
  | "PENDING"
  | "PROCESSING"
  | "READY"
  | "FAILED"
  | "SOFT_DELETED";

export type MediaType = "IMAGE" | "VIDEO";

export type MediaVisibility = "PUBLIC" | "RESTRICTED";

export type MediaDisplayUrl = Record<string, unknown>;

export type MediaAsset = {
  mediaId: string;
  type: MediaType;
  status: MediaStatus;
  visibility: MediaVisibility;
  ownerId: string;
  displayUrl: MediaDisplayUrl | null;
  /** Forward-compatible: not in the current DTO, read when present. */
  failureReason: string | null;
};

export type MediaRequestOptions = {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export type VideoUploadInit = {
  mediaId: string;
  status: "PENDING";
  streamUid: string;
  uploadUrl: string;
  expiresAt: string;
};

export type ImageUploadPresign = {
  mediaId: string;
  status: "PENDING";
  uploadUrl: string;
  headers: Record<string, string>;
  expiresAt: string;
};

export type VideoUploadNotified = {
  mediaId: string;
  status: "PROCESSING";
  changed: boolean;
};

export type ImageUploadConfirmed = {
  mediaId: string;
  status: "READY";
  sizeBytes: number;
  changed: boolean;
};

export type UploadProgress = {
  bytesSent: number;
  totalBytes: number;
};

export type UploadFileInput = {
  fileUri: string;
  uploadUrl: string;
  headers: Record<string, string>;
  onProgress?: (progress: UploadProgress) => void;
  signal?: AbortSignal;
};

export type UploadFileResult = {
  status: number;
  body: string;
  headers: Record<string, string>;
};

export type UploadFile = (input: UploadFileInput) => Promise<UploadFileResult>;

export type PutToUploadUrlInput = {
  fileUri: string;
  uploadUrl: string;
  headers?: Record<string, string>;
  /** When present, an expired URL fails before any bytes are sent. */
  expiresAt?: string;
  onProgress?: (progress: UploadProgress) => void;
  signal?: AbortSignal;
};

export type PutToUploadUrlOptions = {
  /** Injected for tests/E2E; production uses `expo-file-system`. */
  uploadFileImpl?: UploadFile;
  now?: () => number;
};

export type PollUntilReadyOptions = MediaRequestOptions & {
  timeoutMs?: number;
  intervalsMs?: readonly number[];
  getMediaImpl?: (
    mediaId: string,
    options: MediaRequestOptions,
  ) => Promise<MediaAsset>;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
  onStatus?: (asset: MediaAsset) => void;
};

export type MediaErrorCode =
  | "UPLOAD_EXPIRED"
  | "PROCESSING_FAILED"
  | "PROCESSING_TIMEOUT"
  | "SOFT_DELETED";

type MediaErrorOptions = {
  mediaId?: string | null;
  reason?: string | null;
  message?: string;
};

export class MediaError extends Error {
  readonly code: MediaErrorCode;
  readonly mediaId: string | null;
  readonly reason: string | null;

  constructor(code: MediaErrorCode, options: MediaErrorOptions = {}) {
    super(options.message ?? defaultMediaErrorMessage(code, options.reason ?? null));
    this.name = "MediaError";
    this.code = code;
    this.mediaId = options.mediaId ?? null;
    this.reason = options.reason ?? null;
  }
}

export function isMediaError(error: unknown): error is MediaError {
  return error instanceof MediaError;
}

function defaultMediaErrorMessage(
  code: MediaErrorCode,
  reason: string | null,
): string {
  switch (code) {
    case "UPLOAD_EXPIRED":
      return "Upload URL expired. Start the upload again.";
    case "PROCESSING_FAILED":
      return reason === "VIDEO_TOO_LONG"
        ? "Video is longer than the 90 second limit."
        : "Video failed to process.";
    case "PROCESSING_TIMEOUT":
      return "Video processing timed out.";
    case "SOFT_DELETED":
      return "This media is no longer available.";
  }
}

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

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

const DEFAULT_POLL_INTERVALS_MS = [2_000, 3_000, 5_000] as const;
const DEFAULT_POLL_TIMEOUT_MS = 5 * 60_000;
const UPLOAD_URL_REDACTED = "upload://stream";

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

function parseError(url: string, message: string): ApiError {
  return new ApiError({ status: null, code: "PARSE", url, message });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isMediaStatus(value: unknown): value is MediaStatus {
  return (
    value === "PENDING" ||
    value === "PROCESSING" ||
    value === "READY" ||
    value === "FAILED" ||
    value === "SOFT_DELETED"
  );
}

function isMediaType(value: unknown): value is MediaType {
  return value === "IMAGE" || value === "VIDEO";
}

function isVisibility(value: unknown): value is MediaVisibility {
  return value === "PUBLIC" || value === "RESTRICTED";
}

function parseMediaAsset(data: unknown): MediaAsset | null {
  if (
    !isRecord(data) ||
    !isString(data.mediaId) ||
    !isMediaType(data.type) ||
    !isMediaStatus(data.status) ||
    !isVisibility(data.visibility) ||
    !isString(data.ownerId)
  ) {
    return null;
  }
  const displayUrl = data.displayUrl;
  if (displayUrl !== null && !isRecord(displayUrl)) return null;
  return {
    mediaId: data.mediaId,
    type: data.type,
    status: data.status,
    visibility: data.visibility,
    ownerId: data.ownerId,
    displayUrl: displayUrl ?? null,
    failureReason: isString(data.failureReason) ? data.failureReason : null,
  };
}

function stripAuthorization(
  headers: Record<string, string> | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() === "authorization") continue;
    out[key] = value;
  }
  return out;
}

function abortError(): ApiError {
  return new ApiError({
    status: null,
    code: "ABORTED",
    url: UPLOAD_URL_REDACTED,
    message: "[media] Upload aborted",
  });
}

function isAbort(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  return error instanceof Error && error.name === "AbortError";
}

export function isUploadUrlExpired(
  expiresAt: string,
  now: number = Date.now(),
  skewMs = 0,
): boolean {
  const expiry = Date.parse(expiresAt);
  if (!Number.isFinite(expiry)) return true;
  return expiry - skewMs <= now;
}

export function isMediaRateLimited(error: unknown): boolean {
  return isApiError(error) && error.status === 429;
}

export function retryAfterSecondsOf(error: unknown): number | null {
  return isApiError(error) ? error.retryAfterSeconds : null;
}

async function defaultUploadFile(
  input: UploadFileInput,
): Promise<UploadFileResult> {
  // Loaded lazily so importing upload helpers has no Expo runtime side effects.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File, UploadType } = require("expo-file-system") as typeof import("expo-file-system");
  const file = new File(input.fileUri);
  return file.upload(input.uploadUrl, {
    httpMethod: "PUT",
    uploadType: UploadType.BINARY_CONTENT,
    headers: input.headers,
    onProgress: input.onProgress,
    signal: input.signal,
    sessionType: "foreground",
  });
}

export async function initVideo(
  input: { mimeType: string },
  options: MediaRequestOptions = {},
): Promise<VideoUploadInit> {
  const path = endpoints.mediaVideoInit();
  const payload = await client.post<unknown>(
    path,
    { mimeType: input.mimeType },
    {
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
    },
  );
  const data = unwrapData<unknown>(payload);
  if (
    !isRecord(data) ||
    !isString(data.mediaId) ||
    data.status !== "PENDING" ||
    !isString(data.streamUid) ||
    !isString(data.uploadUrl) ||
    !isString(data.expiresAt)
  ) {
    throw parseError(path, "[media] Invalid video init response");
  }
  return {
    mediaId: data.mediaId,
    status: "PENDING",
    streamUid: data.streamUid,
    uploadUrl: data.uploadUrl,
    expiresAt: data.expiresAt,
  };
}

export async function presignImage(
  input: { mimeType: string; ownerType: "USER"; ownerId: string },
  options: MediaRequestOptions = {},
): Promise<ImageUploadPresign> {
  const path = endpoints.mediaImagePresign();
  const payload = await client.post<unknown>(
    path,
    {
      mimeType: input.mimeType,
      ownerType: input.ownerType,
      ownerId: input.ownerId,
    },
    {
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
    },
  );
  const data = unwrapData<unknown>(payload);
  if (
    !isRecord(data) ||
    !isString(data.mediaId) ||
    data.status !== "PENDING" ||
    !isString(data.uploadUrl) ||
    !isRecord(data.headers) ||
    !isString(data.expiresAt)
  ) {
    throw parseError(path, "[media] Invalid image presign response");
  }
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(data.headers)) {
    if (typeof value !== "string") {
      throw parseError(path, "[media] Invalid image presign headers");
    }
    headers[key] = value;
  }
  return {
    mediaId: data.mediaId,
    status: "PENDING",
    uploadUrl: data.uploadUrl,
    headers,
    expiresAt: data.expiresAt,
  };
}

export async function putToUploadUrl(
  input: PutToUploadUrlInput,
  options: PutToUploadUrlOptions = {},
): Promise<UploadFileResult> {
  if (input.expiresAt !== undefined) {
    const now = options.now?.() ?? Date.now();
    if (isUploadUrlExpired(input.expiresAt, now)) {
      throw new MediaError("UPLOAD_EXPIRED");
    }
  }

  const upload = options.uploadFileImpl ?? defaultUploadFile;
  const headers = stripAuthorization(input.headers);

  let result: UploadFileResult;
  try {
    result = await upload({
      fileUri: input.fileUri,
      uploadUrl: input.uploadUrl,
      headers,
      onProgress: input.onProgress,
      signal: input.signal,
    });
  } catch (error) {
    if (isApiError(error)) throw error;
    if (isAbort(error, input.signal)) throw abortError();
    logger.warn("[media] upload failed", { code: "NETWORK" });
    throw new ApiError({
      status: null,
      code: "NETWORK",
      url: UPLOAD_URL_REDACTED,
      message: "[media] Upload network request failed",
    });
  }

  if (result.status < 200 || result.status >= 300) {
    throw new ApiError({
      status: result.status,
      code: "HTTP",
      url: UPLOAD_URL_REDACTED,
      message: `[media] Upload failed -> ${result.status}`,
    });
  }
  return result;
}

export function putImage(
  input: PutToUploadUrlInput,
  options: PutToUploadUrlOptions = {},
): Promise<UploadFileResult> {
  return putToUploadUrl(input, options);
}

export async function notifyUploaded(
  mediaId: string,
  options: MediaRequestOptions = {},
): Promise<VideoUploadNotified> {
  const path = endpoints.mediaVideoNotifyUploaded(mediaId);
  const payload = await client.post<unknown>(
    path,
    undefined,
    {
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
    },
  );
  const data = unwrapData<unknown>(payload);
  if (
    !isRecord(data) ||
    !isString(data.mediaId) ||
    data.status !== "PROCESSING" ||
    typeof data.changed !== "boolean"
  ) {
    throw parseError(path, "[media] Invalid notify-uploaded response");
  }
  return {
    mediaId: data.mediaId,
    status: "PROCESSING",
    changed: data.changed,
  };
}

export async function getMedia(
  mediaId: string,
  options: MediaRequestOptions = {},
): Promise<MediaAsset> {
  const path = endpoints.media(mediaId);
  const payload = await client.get<unknown>(path, {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
    signal: options.signal,
  });
  const data = unwrapData<unknown>(payload);
  const asset = parseMediaAsset(data);
  if (!asset) {
    throw parseError(path, "[media] Invalid media response");
  }
  return asset;
}

export async function confirmImage(
  mediaId: string,
  options: MediaRequestOptions = {},
): Promise<ImageUploadConfirmed> {
  const path = endpoints.mediaConfirm(mediaId);
  const payload = await client.post<unknown>(
    path,
    undefined,
    {
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
    },
  );
  const data = unwrapData<unknown>(payload);
  if (
    !isRecord(data) ||
    !isString(data.mediaId) ||
    data.status !== "READY" ||
    typeof data.sizeBytes !== "number" ||
    typeof data.changed !== "boolean"
  ) {
    throw parseError(path, "[media] Invalid confirm-image response");
  }
  return {
    mediaId: data.mediaId,
    status: "READY",
    sizeBytes: data.sizeBytes,
    changed: data.changed,
  };
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, Math.max(0, ms));
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function pollUntilReady(
  mediaId: string,
  options: PollUntilReadyOptions = {},
): Promise<MediaAsset> {
  const {
    timeoutMs = DEFAULT_POLL_TIMEOUT_MS,
    intervalsMs = DEFAULT_POLL_INTERVALS_MS,
    getMediaImpl = getMedia,
    sleep = sleepWithSignal,
    now = Date.now,
    onStatus,
    signal,
    ...request
  } = options;
  const intervals =
    intervalsMs.length > 0 ? intervalsMs : DEFAULT_POLL_INTERVALS_MS;
  const startedAt = now();
  let attempt = 0;

  for (;;) {
    if (signal?.aborted) throw abortError();

    const asset = await getMediaImpl(mediaId, { ...request, signal });
    onStatus?.(asset);

    if (asset.status === "READY") return asset;
    if (asset.status === "FAILED") {
      throw new MediaError("PROCESSING_FAILED", {
        mediaId,
        reason: asset.failureReason,
      });
    }
    if (asset.status === "SOFT_DELETED") {
      throw new MediaError("SOFT_DELETED", { mediaId });
    }

    const elapsed = now() - startedAt;
    if (elapsed >= timeoutMs) {
      throw new MediaError("PROCESSING_TIMEOUT", { mediaId });
    }

    const interval = intervals[Math.min(attempt, intervals.length - 1)] ?? 5_000;
    attempt += 1;
    await sleep(Math.min(interval, timeoutMs - elapsed), signal);
  }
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

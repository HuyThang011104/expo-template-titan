/**
 * P1 video pipeline: init → PUT → notify → poll, plus rate-limit parsing,
 * FAILED handling, timeout, expired upload URLs, and mock-state integration.
 */

import { ApiError, isApiError, createMockFetch } from "../../api";
import {
  MediaError,
  getMedia,
  initVideo,
  isMediaError,
  isUploadUrlExpired,
  notifyUploaded,
  pollUntilReady,
  putToUploadUrl,
  type MediaAsset,
  type UploadFile,
} from "../upload";

jest.mock("../../storage/secure", () => ({
  getSecureItem: jest.fn(async () => null),
  setSecureItem: jest.fn(async () => {}),
  deleteSecureItem: jest.fn(async () => {}),
}));

function jsonResponse(body: unknown, status: number, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...(headers ?? {}) },
  });
}

function envelope(data: unknown, statusCode = 200) {
  return {
    success: true,
    statusCode,
    path: "/",
    timestamp: new Date().toISOString(),
    data,
  };
}

function asset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    mediaId: "media-1",
    type: "VIDEO",
    status: "PROCESSING",
    visibility: "PUBLIC",
    ownerId: "user-1",
    displayUrl: null,
    failureReason: null,
    ...overrides,
  };
}

async function catchError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected promise to reject");
}

const okUpload: UploadFile = jest.fn(async () => ({
  status: 200,
  body: "",
  headers: {},
}));

describe("video pipeline", () => {
  it("init posts only mimeType (no schoolId) and unwraps the envelope", async () => {
    let body: unknown;
    const fetchImpl = jest.fn(async (...args: [RequestInfo | URL, RequestInit?]) => {
      body = JSON.parse(String(args[1]?.body)) as unknown;
      return jsonResponse(
        envelope({
          mediaId: "media-1",
          status: "PENDING",
          streamUid: "stream-1",
          uploadUrl: "https://upload.example/1",
          expiresAt: "2026-11-11T10:30:00.000Z",
        }),
        201,
      );
    });

    const init = await initVideo({ mimeType: "video/mp4" }, { fetchImpl });

    expect(body).toEqual({ mimeType: "video/mp4" });
    expect(init).toEqual({
      mediaId: "media-1",
      status: "PENDING",
      streamUid: "stream-1",
      uploadUrl: "https://upload.example/1",
      expiresAt: "2026-11-11T10:30:00.000Z",
    });
  });

  it("parses a 429 with metadata.retryAfterSeconds and server code", async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse(
        {
          success: false,
          statusCode: 429,
          code: "MEDIA.RATE_LIMITED",
          metadata: { retryAfterSeconds: 42 },
        },
        429,
        { "Retry-After": "42" },
      ),
    );

    const error = await catchError(
      initVideo({ mimeType: "video/mp4" }, { fetchImpl }),
    );

    expect(isApiError(error)).toBe(true);
    if (!isApiError(error)) return;
    expect(error.status).toBe(429);
    expect(error.retryAfterSeconds).toBe(42);
    expect(error.serverCode).toBe("MEDIA.RATE_LIMITED");
  });

  it("surfaces a notify 404 when the caller is not the owner", async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse({ message: "[mock] No route" }, 404),
    );

    const error = await catchError(notifyUploaded("media-1", { fetchImpl }));

    expect(isApiError(error)).toBe(true);
    if (!isApiError(error)) return;
    expect(error.status).toBe(404);
    expect(error.code).toBe("HTTP");
  });

  it("runs the mock state machine init → PUT → notify → poll READY", async () => {
    const fetchImpl = createMockFetch({ delayMs: 0 });
    const progress = jest.fn();
    const uploadFileImpl = jest.fn(async (input) => {
      input.onProgress?.({ bytesSent: 50, totalBytes: 100 });
      return { status: 200, body: "", headers: {} };
    });

    const init = await initVideo({ mimeType: "video/mp4" }, { fetchImpl });
    expect(init.status).toBe("PENDING");

    await putToUploadUrl(
      {
        fileUri: "file:///export.mp4",
        uploadUrl: init.uploadUrl,
        expiresAt: init.expiresAt,
        onProgress: progress,
      },
      { uploadFileImpl },
    );
    expect(uploadFileImpl).toHaveBeenCalledTimes(1);

    const notified = await notifyUploaded(init.mediaId, { fetchImpl });
    expect(notified.status).toBe("PROCESSING");

    const ready = await pollUntilReady(init.mediaId, {
      fetchImpl,
      sleep: async () => {},
      intervalsMs: [0],
    });

    expect(ready.status).toBe("READY");
    expect(ready.mediaId).toBe(init.mediaId);
    expect(progress).toHaveBeenCalledWith({ bytesSent: 50, totalBytes: 100 });
  });

  it("fails a VIDEO_TOO_LONG asset through the mock state machine", async () => {
    const fetchImpl = createMockFetch({ delayMs: 0 });
    const uploadFileImpl = jest.fn(async () => ({
      status: 200,
      body: "",
      headers: {},
    }));

    const init = await initVideo({ mimeType: "video/x-mock-too-long" }, { fetchImpl });
    await putToUploadUrl(
      { fileUri: "file:///too-long.mp4", uploadUrl: init.uploadUrl, expiresAt: init.expiresAt },
      { uploadFileImpl },
    );
    await notifyUploaded(init.mediaId, { fetchImpl });

    const error = await catchError(
      pollUntilReady(init.mediaId, { fetchImpl, sleep: async () => {} }),
    );

    expect(isMediaError(error)).toBe(true);
    if (!isMediaError(error)) return;
    expect(error.code).toBe("PROCESSING_FAILED");
    expect(error.reason).toBe("VIDEO_TOO_LONG");
  });

  it("fails a VIDEO_TOO_LONG asset after polling", async () => {
    const getMediaImpl = jest.fn(async () =>
      asset({ status: "FAILED", failureReason: "VIDEO_TOO_LONG" }),
    );

    const error = await catchError(
      pollUntilReady("media-1", { getMediaImpl, sleep: async () => {} }),
    );

    expect(isMediaError(error)).toBe(true);
    if (!isMediaError(error)) return;
    expect(error.code).toBe("PROCESSING_FAILED");
    expect(error.reason).toBe("VIDEO_TOO_LONG");
    expect(error.message).toContain("90 second");
  });

  it("times out while the asset stays PROCESSING", async () => {
    let clock = 0;
    const getMediaImpl = jest.fn(async () => asset({ status: "PROCESSING" }));

    const error = await catchError(
      pollUntilReady("media-1", {
        getMediaImpl,
        timeoutMs: 5_000,
        intervalsMs: [2_000, 3_000, 5_000],
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
      }),
    );

    expect(isMediaError(error)).toBe(true);
    if (!isMediaError(error)) return;
    expect(error.code).toBe("PROCESSING_TIMEOUT");
    expect(getMediaImpl).toHaveBeenCalledTimes(3);
  });

  it("rejects an expired upload URL before sending bytes", async () => {
    const uploadFileImpl = jest.fn();

    const error = await catchError(
      putToUploadUrl(
        {
          fileUri: "file:///export.mp4",
          uploadUrl: "https://upload.example/1",
          expiresAt: "2026-11-11T10:00:00.000Z",
        },
        {
          uploadFileImpl,
          now: () => Date.parse("2026-11-11T10:01:00.000Z"),
        },
      ),
    );

    expect(isMediaError(error)).toBe(true);
    if (!isMediaError(error)) return;
    expect(error.code).toBe("UPLOAD_EXPIRED");
    expect(uploadFileImpl).not.toHaveBeenCalled();
  });

  it("re-inits with a fresh mediaId when the upload URL expired", async () => {
    const fetchImpl = createMockFetch({ delayMs: 0 });
    const uploadFileImpl = jest.fn(async () => ({
      status: 200,
      body: "",
      headers: {},
    }));

    const first = await initVideo({ mimeType: "video/mp4" }, { fetchImpl });
    const expiredNow = Date.parse(first.expiresAt) + 1;

    const expired = await catchError(
      putToUploadUrl(
        {
          fileUri: "file:///export.mp4",
          uploadUrl: first.uploadUrl,
          expiresAt: first.expiresAt,
        },
        { uploadFileImpl, now: () => expiredNow },
      ),
    );

    expect(isMediaError(expired) ? expired.code : null).toBe("UPLOAD_EXPIRED");
    expect(uploadFileImpl).not.toHaveBeenCalled();

    const second = await initVideo({ mimeType: "video/mp4" }, { fetchImpl });
    expect(second.mediaId).not.toBe(first.mediaId);
    expect(second.uploadUrl).not.toBe(first.uploadUrl);

    await putToUploadUrl(
      {
        fileUri: "file:///export.mp4",
        uploadUrl: second.uploadUrl,
        expiresAt: second.expiresAt,
      },
      { uploadFileImpl },
    );
    expect(uploadFileImpl).toHaveBeenCalledTimes(1);
  });

  it("stops polling when the caller aborts", async () => {
    const controller = new AbortController();
    controller.abort();

    const error = await catchError(
      pollUntilReady("media-1", {
        getMediaImpl: jest.fn(),
        signal: controller.signal,
      }),
    );

    expect(isApiError(error)).toBe(true);
    if (!isApiError(error)) return;
    expect(error.code).toBe("ABORTED");
  });

  it("parses media detail status and displayUrl", async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse(
        envelope({
          mediaId: "media-1",
          type: "VIDEO",
          status: "READY",
          visibility: "PUBLIC",
          ownerId: "user-1",
          displayUrl: {
            kind: "video-public",
            mediaId: "media-1",
            visibility: "PUBLIC",
            playbackUrl: "https://cdn.example/video.m3u8",
            thumbnailUrl: "https://cdn.example/thumb.jpg",
          },
        }),
        200,
      ),
    );

    const media = await getMedia("media-1", { fetchImpl });

    expect(media.status).toBe("READY");
    expect(media.displayUrl).toMatchObject({
      kind: "video-public",
      playbackUrl: "https://cdn.example/video.m3u8",
    });
  });

  it("treats malformed media detail as PARSE", async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse(envelope({ mediaId: "media-1" }), 200),
    );

    const error = await catchError(getMedia("media-1", { fetchImpl }));

    expect(error).toBeInstanceOf(ApiError);
    expect(isApiError(error) ? error.code : null).toBe("PARSE");
  });

  // Keep last: the mock rate limit counts every successful init in this module.
  it("rate limits after 10 mock inits per hour", async () => {
    const fetchImpl = createMockFetch({ delayMs: 0 });
    let error: unknown;

    for (let attempt = 0; attempt < 12; attempt += 1) {
      try {
        await initVideo({ mimeType: "video/mp4" }, { fetchImpl });
      } catch (caught) {
        error = caught;
        break;
      }
    }

    expect(isApiError(error)).toBe(true);
    if (!isApiError(error)) return;
    expect(error.status).toBe(429);
    expect(error.serverCode).toBe("MEDIA.RATE_LIMITED");
    expect(error.retryAfterSeconds).toBeGreaterThan(0);
  });
});

describe("isUploadUrlExpired", () => {
  it("compares expiry against the injected clock and skew", () => {
    const expiresAt = "2026-11-11T10:00:00.000Z";
    expect(isUploadUrlExpired(expiresAt, Date.parse("2026-11-11T09:59:00.000Z"))).toBe(false);
    expect(isUploadUrlExpired(expiresAt, Date.parse("2026-11-11T10:00:00.000Z"))).toBe(true);
    expect(
      isUploadUrlExpired(
        expiresAt,
        Date.parse("2026-11-11T09:56:00.000Z"),
        5 * 60_000,
      ),
    ).toBe(true);
  });

  it("fails closed on an invalid timestamp", () => {
    expect(isUploadUrlExpired("not-a-date", Date.now())).toBe(true);
  });
});

describe("MediaError", () => {
  it("exposes the failure code, media id, and reason", () => {
    const error = new MediaError("PROCESSING_FAILED", {
      mediaId: "media-1",
      reason: "ENCODE_ERROR",
    });
    expect(error.code).toBe("PROCESSING_FAILED");
    expect(error.mediaId).toBe("media-1");
    expect(error.reason).toBe("ENCODE_ERROR");
    expect(okUpload).toBeDefined();
  });
});

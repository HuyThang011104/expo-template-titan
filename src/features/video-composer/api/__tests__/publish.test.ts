/**
 * P2 publish orchestration: cover optional, resumable video stages, new
 * create-post contract, create retry with the same `clientRequestId`, and
 * hydrate fallback.
 *
 * Transports are mocked at the module seam; the wire details are covered by
 * the shared upload + entity schema tests.
 */

import { ApiError } from "@/shared/api/errors";

import { createVideoDraft } from "../../lib/draft-schema";
import { buildUserKey, draftPaths } from "../../lib/paths";
import type { VideoDraft, VideoDraftSource } from "../../types";
import { PublishError, publishVideoDraft } from "../publish";

jest.mock("react-native-skia-webgpu-video", () => ({
  drawVideoFrame: jest.fn(),
  configureVideoMemory: jest.fn(),
  exportVideoComposition: jest.fn(),
  getVideoResourceStats: jest.fn(),
}));

const mockCreateContentPostRemote = jest.fn();
const mockFetchPost = jest.fn();
const mockPresignImage = jest.fn();
const mockPutImage = jest.fn();
const mockConfirmImage = jest.fn();
const mockInitVideo = jest.fn();
const mockPutToUploadUrl = jest.fn();
const mockNotifyUploaded = jest.fn();
const mockPollUntilReady = jest.fn();
const mockCheckpoint = jest.fn();

jest.mock("@/entities/post", () => ({
  createContentPostRemote: (...args: unknown[]) =>
    mockCreateContentPostRemote(...args),
  fetchPost: (...args: unknown[]) => mockFetchPost(...args),
  parseCreateContentPostRequest: (input: unknown) => input,
}));

jest.mock("@/shared/media", () => ({
  isMediaError: (error: unknown) =>
    error !== null &&
    typeof error === "object" &&
    (error as { name?: string }).name === "MediaError",
  presignImage: (...args: unknown[]) => mockPresignImage(...args),
  putImage: (...args: unknown[]) => mockPutImage(...args),
  confirmImage: (...args: unknown[]) => mockConfirmImage(...args),
  initVideo: (...args: unknown[]) => mockInitVideo(...args),
  putToUploadUrl: (...args: unknown[]) => mockPutToUploadUrl(...args),
  notifyUploaded: (...args: unknown[]) => mockNotifyUploaded(...args),
  pollUntilReady: (...args: unknown[]) => mockPollUntilReady(...args),
}));

const ROOT = "/data/Documents";
const USER_ID = "user_1";
const DRAFT_ID = "11111111-1111-4111-8111-111111111111";
const CLIENT_ID = "22222222-2222-4222-8222-222222222222";

const SOURCE: VideoDraftSource = {
  path: "/data/Documents/source.mp4",
  mimeType: "video/mp4",
  width: 1080,
  height: 1920,
  durationMs: 40_000,
  fileSize: 48_000_000,
  rotationDegrees: 0,
  codec: "h264",
  bitDepth: 8,
  isHdr: false,
  hasAudio: true,
};

const paths = draftPaths(ROOT, buildUserKey(USER_ID), DRAFT_ID);

const CREATED_POST = {
  id: "post_789",
  authorId: USER_ID,
  body: "Hello",
  media: [],
  likeCount: 0,
  likedByMe: false,
  visibilityScope: "PUBLIC",
  createdAt: "2026-11-09T10:00:00.000Z",
};

function futureExpiresAt(): string {
  return new Date(Date.now() + 30 * 60_000).toISOString();
}

function readyUpload(overrides: Record<string, unknown> = {}) {
  return {
    mediaId: "med_video",
    uploadUrl: "https://upload.example/video",
    expiresAt: futureExpiresAt(),
    status: "ready" as const,
    ...overrides,
  };
}

function draft(overrides: Partial<VideoDraft> = {}): VideoDraft {
  return {
    ...createVideoDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: { startMs: 0, endMs: 37_000 },
      id: DRAFT_ID,
      clientPostId: CLIENT_ID,
      now: new Date("2026-11-09T09:00:00.000Z"),
    }),
    caption: "Hello",
    cover: { timeMs: 0, custom: true },
    ...overrides,
  };
}

function apiError(
  status: number,
  code: "HTTP" | "NETWORK" | "PARSE" | "TIMEOUT",
  extra: { retryAfterSeconds?: number; serverCode?: string } = {},
): ApiError {
  return new ApiError({
    status: status === 0 ? null : status,
    code,
    url: "/api/content/posts",
    message: "failed",
    serverCode: extra.serverCode ?? null,
    retryAfterSeconds: extra.retryAfterSeconds ?? null,
  });
}

function mediaError(code: string, reason: string | null = null): Error {
  return Object.assign(new Error(code), {
    name: "MediaError",
    code,
    reason,
  });
}

async function catchError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected promise to reject");
}

function publish(overrides: Record<string, unknown> = {}) {
  return publishVideoDraft({
    draft: draft(),
    exportPath: paths.exportFile,
    coverPath: paths.cover,
    fetchImpl: jest.fn(),
    onCheckpoint: mockCheckpoint,
    ...(overrides as object),
  });
}

describe("publishVideoDraft", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPresignImage.mockResolvedValue({
      mediaId: "med_cover",
      status: "PENDING",
      uploadUrl: "https://upload.example/cover",
      headers: { "Content-Type": "image/jpeg" },
      expiresAt: "2026-11-09T09:10:00.000Z",
    });
    mockPutImage.mockResolvedValue({ status: 200, body: "", headers: {} });
    mockConfirmImage.mockResolvedValue({
      mediaId: "med_cover",
      status: "READY",
      sizeBytes: 420_000,
      changed: true,
    });
    mockInitVideo.mockResolvedValue({
      mediaId: "med_video",
      status: "PENDING",
      streamUid: "stream-1",
      uploadUrl: "https://upload.example/video",
      expiresAt: "2026-11-09T09:30:00.000Z",
    });
    mockPutToUploadUrl.mockResolvedValue({ status: 200, body: "", headers: {} });
    mockNotifyUploaded.mockResolvedValue({
      mediaId: "med_video",
      status: "PROCESSING",
      changed: true,
    });
    mockPollUntilReady.mockResolvedValue({
      mediaId: "med_video",
      type: "VIDEO",
      status: "READY",
      visibility: "PUBLIC",
      ownerId: USER_ID,
      displayUrl: null,
      failureReason: null,
    });
    mockCreateContentPostRemote.mockResolvedValue("post_789");
    mockFetchPost.mockResolvedValue(CREATED_POST);
  });

  it("uploads cover then video then creates the post with the new contract", async () => {
    const result = await publish();

    expect(result).toEqual({ postId: "post_789", post: CREATED_POST });
    expect(mockPresignImage).toHaveBeenCalledTimes(1);
    expect(mockPutImage).toHaveBeenCalledTimes(1);
    expect(mockConfirmImage).toHaveBeenCalledTimes(1);
    expect(mockInitVideo).toHaveBeenCalledTimes(1);
    expect(mockPutToUploadUrl).toHaveBeenCalledTimes(1);
    expect(mockNotifyUploaded).toHaveBeenCalledTimes(1);
    expect(mockPollUntilReady).toHaveBeenCalledTimes(1);
    expect(mockCreateContentPostRemote).toHaveBeenCalledTimes(1);
    expect(mockFetchPost).toHaveBeenCalledWith("post_789", expect.anything());

    const [presignInput] = mockPresignImage.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(presignInput).toEqual({
      mimeType: "image/jpeg",
      ownerType: "USER",
      ownerId: USER_ID,
    });
    expect(presignInput).not.toHaveProperty("schoolId");

    const [putImageInput] = mockPutImage.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(putImageInput).toMatchObject({
      fileUri: paths.cover,
      uploadUrl: "https://upload.example/cover",
      headers: { "Content-Type": "image/jpeg" },
    });

    const [initInput] = mockInitVideo.mock.calls[0] as [Record<string, unknown>];
    expect(initInput).toEqual({ mimeType: "video/mp4" });
    expect(initInput).not.toHaveProperty("schoolId");

    const [createRequest] = mockCreateContentPostRemote.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(createRequest).toEqual({
      ownerType: "USER",
      ownerId: USER_ID,
      visibilityScope: "PUBLIC",
      visibilityRefId: null,
      content: "Hello",
      mediaIds: ["med_video"],
      coverMediaId: "med_cover",
      clientRequestId: CLIENT_ID,
      poll: null,
      publishImmediately: true,
    });
    expect(createRequest).not.toHaveProperty("schoolId");
    expect(createRequest).not.toHaveProperty("body");
    expect(createRequest).not.toHaveProperty("video");
  });

  it("skips the cover pipeline when no cover path is provided", async () => {
    const result = await publish({ coverPath: undefined });

    expect(result.postId).toBe("post_789");
    expect(mockPresignImage).not.toHaveBeenCalled();
    expect(mockPutImage).not.toHaveBeenCalled();
    expect(mockConfirmImage).not.toHaveBeenCalled();

    const [createRequest] = mockCreateContentPostRemote.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(createRequest).not.toHaveProperty("coverMediaId");
  });

  it("uses the system frame by default and never uploads a cover", async () => {
    const result = await publish({
      draft: draft({ cover: { timeMs: 0, custom: false }, coverMediaId: null }),
    });

    expect(result.postId).toBe("post_789");
    expect(mockPresignImage).not.toHaveBeenCalled();
    expect(mockPutImage).not.toHaveBeenCalled();
    expect(mockConfirmImage).not.toHaveBeenCalled();

    const [createRequest] = mockCreateContentPostRemote.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(createRequest).not.toHaveProperty("coverMediaId");
  });

  it("resumes an uploaded session at notify without re-uploading", async () => {
    const result = await publish({
      coverPath: undefined,
      draft: draft({
        coverMediaId: "med_cover",
        upload: {
          mediaId: "med_video",
          uploadUrl: "https://upload.example/video",
          expiresAt: futureExpiresAt(),
          status: "uploaded",
        },
      }),
    });

    expect(result.postId).toBe("post_789");
    expect(mockInitVideo).not.toHaveBeenCalled();
    expect(mockPutToUploadUrl).not.toHaveBeenCalled();
    expect(mockNotifyUploaded).toHaveBeenCalledTimes(1);
    expect(mockPollUntilReady).toHaveBeenCalledTimes(1);
  });

  it("resumes a processing session at poll without PUT or notify", async () => {
    const result = await publish({
      coverPath: undefined,
      draft: draft({
        coverMediaId: "med_cover",
        upload: {
          mediaId: "med_video",
          uploadUrl: "https://upload.example/video",
          expiresAt: futureExpiresAt(),
          status: "processing",
        },
      }),
    });

    expect(result.postId).toBe("post_789");
    expect(mockInitVideo).not.toHaveBeenCalled();
    expect(mockPutToUploadUrl).not.toHaveBeenCalled();
    expect(mockNotifyUploaded).not.toHaveBeenCalled();
    expect(mockPollUntilReady).toHaveBeenCalledTimes(1);
  });

  it("uses a ready session to create the post without touching media", async () => {
    const result = await publish({
      coverPath: undefined,
      draft: draft({ coverMediaId: null, upload: readyUpload() }),
    });

    expect(result.postId).toBe("post_789");
    expect(mockInitVideo).not.toHaveBeenCalled();
    expect(mockPutToUploadUrl).not.toHaveBeenCalled();
    expect(mockNotifyUploaded).not.toHaveBeenCalled();
    expect(mockPollUntilReady).not.toHaveBeenCalled();

    const [createRequest] = mockCreateContentPostRemote.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(createRequest).toMatchObject({ mediaIds: ["med_video"] });
    expect(createRequest).not.toHaveProperty("coverMediaId");
  });

  it("re-inits an expired session instead of using the old upload URL", async () => {
    await publish({
      coverPath: undefined,
      draft: draft({
        coverMediaId: "med_cover",
        upload: readyUpload({
          status: "initialized",
          uploadUrl: "https://upload.example/expired",
          expiresAt: "2026-11-09T08:00:00.000Z",
        }),
      }),
    });

    expect(mockCheckpoint).toHaveBeenCalledWith({ upload: null });
    expect(mockInitVideo).toHaveBeenCalledTimes(1);
    const [putInput] = mockPutToUploadUrl.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(putInput).toMatchObject({
      fileUri: paths.exportFile,
      uploadUrl: "https://upload.example/video",
    });
  });

  it("maps a 413 on the cover to TOO_LARGE without uploading the video", async () => {
    mockPutImage.mockRejectedValue(apiError(413, "HTTP"));

    const error = (await catchError(publish())) as PublishError;

    expect(error).toBeInstanceOf(PublishError);
    expect(error.code).toBe("TOO_LARGE");
    expect(error.retryable).toBe(false);
    expect(error.stage).toBe("cover");
    expect(mockInitVideo).not.toHaveBeenCalled();
    expect(mockCreateContentPostRemote).not.toHaveBeenCalled();
  });

  it("keeps a video 5xx retryable and never calls the post endpoint", async () => {
    mockInitVideo.mockRejectedValue(apiError(500, "HTTP"));

    const error = (await catchError(publish())) as PublishError;

    expect(error.code).toBe("SERVER");
    expect(error.retryable).toBe(true);
    expect(error.stage).toBe("video");
    expect(mockInitVideo).toHaveBeenCalledTimes(1);
    expect(mockCreateContentPostRemote).not.toHaveBeenCalled();
  });

  it("maps rate limiting with the server retry-after hint", async () => {
    mockInitVideo.mockRejectedValue(
      apiError(429, "HTTP", {
        serverCode: "MEDIA.RATE_LIMITED",
        retryAfterSeconds: 42,
      }),
    );

    const error = (await catchError(
      publish({ coverPath: undefined }),
    )) as PublishError;

    expect(error.code).toBe("RATE_LIMITED");
    expect(error.retryable).toBe(true);
    expect(error.retryAfterSeconds).toBe(42);
    expect(error.stage).toBe("video");
  });

  it("keeps a processing timeout resumable instead of clearing the session", async () => {
    mockPollUntilReady.mockRejectedValue(mediaError("PROCESSING_TIMEOUT"));

    const error = (await catchError(
      publish({ coverPath: undefined }),
    )) as PublishError;

    expect(error.code).toBe("TIMEOUT");
    expect(error.retryable).toBe(true);
    expect(error.stage).toBe("video");
    expect(mockCheckpoint).not.toHaveBeenCalledWith({ upload: null });
  });

  it("clears an encode failure so retry starts a new init", async () => {
    mockPollUntilReady.mockRejectedValue(
      mediaError("PROCESSING_FAILED", "VIDEO_TOO_LONG"),
    );

    const error = (await catchError(
      publish({ coverPath: undefined }),
    )) as PublishError;

    expect(error.code).toBe("TOO_LARGE");
    expect(error.retryable).toBe(false);
    expect(mockCheckpoint).toHaveBeenCalledWith({ upload: null });
  });

  it("lets a 5xx create retry with the same idempotency key and no re-upload", async () => {
    mockCreateContentPostRemote.mockRejectedValueOnce(apiError(500, "HTTP"));
    const first = (await catchError(publish())) as PublishError;

    expect(first.code).toBe("SERVER");
    expect(first.stage).toBe("post");
    expect(mockInitVideo).toHaveBeenCalledTimes(1);
    expect(mockPutToUploadUrl).toHaveBeenCalledTimes(1);
    expect(mockNotifyUploaded).toHaveBeenCalledTimes(1);
    expect(mockPollUntilReady).toHaveBeenCalledTimes(1);
    expect(mockCreateContentPostRemote).toHaveBeenCalledTimes(1);

    jest.clearAllMocks();
    mockCreateContentPostRemote.mockResolvedValue("post_789");
    const second = await publish({
      draft: draft({ coverMediaId: "med_cover", upload: readyUpload() }),
    });

    expect(second).toEqual({ postId: "post_789", post: CREATED_POST });
    expect(mockInitVideo).not.toHaveBeenCalled();
    expect(mockPutToUploadUrl).not.toHaveBeenCalled();
    expect(mockNotifyUploaded).not.toHaveBeenCalled();
    expect(mockPollUntilReady).not.toHaveBeenCalled();
    const [createRequest] = mockCreateContentPostRemote.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(createRequest).toMatchObject({ clientRequestId: CLIENT_ID });
  });

  it("returns the post id when the hydrate fails instead of retrying upload", async () => {
    mockFetchPost.mockRejectedValue(apiError(0, "NETWORK"));

    const result = await publish({ coverPath: undefined });

    expect(result).toEqual({ postId: "post_789", post: null });
    expect(mockCreateContentPostRemote).toHaveBeenCalledTimes(1);
    expect(mockInitVideo).toHaveBeenCalledTimes(1);
  });

  it("retries an invalid post response exactly once then fails with PARSE", async () => {
    mockCreateContentPostRemote.mockResolvedValue(null);

    const error = (await catchError(publish({ coverPath: undefined }))) as PublishError;

    expect(error.code).toBe("PARSE");
    expect(error.retryable).toBe(true);
    expect(mockCreateContentPostRemote).toHaveBeenCalledTimes(2);
  });
});

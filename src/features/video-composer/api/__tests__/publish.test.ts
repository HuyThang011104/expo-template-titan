/**
 * VC4.1 publish orchestration: cover → video → post order, Idempotency-Key,
 * no video auto-retry, PARSE retry once, and §11.5 error mapping.
 *
 * Upload/post transports are mocked at the module seam; the wire details are
 * covered by the shared upload + entity schema tests.
 */

import { ApiError } from "@/shared/api/errors";

import { createVideoDraft } from "../../lib/draft-schema";
import { buildUserKey, draftPaths } from "../../lib/paths";
import type { VideoDraftSource } from "../../types";
import { PublishError, publishVideoDraft } from "../publish";

jest.mock("react-native-skia-webgpu-video", () => ({
  drawVideoFrame: jest.fn(),
  configureVideoMemory: jest.fn(),
  exportVideoComposition: jest.fn(),
  getVideoResourceStats: jest.fn(),
}));

const mockCreateVideoPostRemote = jest.fn();
const mockPresignImage = jest.fn();
const mockPutImage = jest.fn();
const mockConfirmImage = jest.fn();
const mockInitVideo = jest.fn();
const mockPutToUploadUrl = jest.fn();
const mockNotifyUploaded = jest.fn();
const mockPollUntilReady = jest.fn();

jest.mock("@/entities/post", () => ({
  createVideoPostRemote: (...args: unknown[]) =>
    mockCreateVideoPostRemote(...args),
  parseCreateVideoPostInput: (input: unknown) => input,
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
  media: [{ kind: "video" as const, url: "https://cdn.example/video/1.mp4" }],
  video: {
    durationMs: 37_000,
    width: 1080,
    height: 1920,
    thumbnailUrl: "https://cdn.example/cover/1.jpg",
    hasAudio: true,
  },
  likeCount: 0,
  likedByMe: false,
  createdAt: "2026-11-09T10:00:00.000Z",
};

function draft() {
  return createVideoDraft({
    userId: USER_ID,
    source: SOURCE,
    trim: { startMs: 0, endMs: 37_000 },
    id: DRAFT_ID,
    clientPostId: CLIENT_ID,
    now: new Date("2026-11-09T09:00:00.000Z"),
  });
}

function apiError(status: number, code: "HTTP" | "NETWORK" | "PARSE" | "TIMEOUT"): ApiError {
  return new ApiError({
    status: status === 0 ? null : status,
    code,
    url: "/uploads",
    message: "failed",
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

function publish(fetchImpl: typeof fetch = jest.fn()) {
  return publishVideoDraft({
    draft: draft(),
    exportPath: paths.exportFile,
    coverPath: paths.cover,
    fetchImpl,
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
    mockCreateVideoPostRemote.mockResolvedValue(CREATED_POST);
  });

  it("runs cover then video pipeline then post with the idempotency key", async () => {
    const post = await publish();

    expect(post.id).toBe("post_789");
    expect(mockPresignImage).toHaveBeenCalledTimes(1);
    expect(mockPutImage).toHaveBeenCalledTimes(1);
    expect(mockConfirmImage).toHaveBeenCalledTimes(1);
    expect(mockInitVideo).toHaveBeenCalledTimes(1);
    expect(mockPutToUploadUrl).toHaveBeenCalledTimes(1);
    expect(mockNotifyUploaded).toHaveBeenCalledTimes(1);
    expect(mockPollUntilReady).toHaveBeenCalledTimes(1);
    expect(mockCreateVideoPostRemote).toHaveBeenCalledTimes(1);

    const [presignInput, presignOptions] = mockPresignImage.mock.calls[0] as [
      Record<string, unknown>,
      { fetchImpl?: typeof fetch },
    ];
    expect(presignInput).toEqual({
      mimeType: "image/jpeg",
      ownerType: "USER",
      ownerId: USER_ID,
    });
    expect(presignOptions.fetchImpl).toBeDefined();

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

    const [putVideoInput] = mockPutToUploadUrl.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(putVideoInput).toMatchObject({
      fileUri: paths.exportFile,
      uploadUrl: "https://upload.example/video",
    });

    const [input, options] = mockCreateVideoPostRemote.mock.calls[0] as [
      Record<string, unknown>,
      { idempotencyKey: string },
    ];
    expect(input).toMatchObject({
      videoMediaId: "med_video",
      coverMediaId: "med_cover",
      durationMs: 37_000,
      width: 1080,
      height: 1920,
      hasAudio: true,
    });
    expect(options.idempotencyKey).toBe(CLIENT_ID);
  });

  it("maps a 413 on the cover to TOO_LARGE without uploading the video", async () => {
    mockPutImage.mockRejectedValue(apiError(413, "HTTP"));

    const error = (await catchError(publish())) as PublishError;

    expect(error).toBeInstanceOf(PublishError);
    expect(error.code).toBe("TOO_LARGE");
    expect(error.retryable).toBe(false);
    expect(error.stage).toBe("cover");
    expect(mockInitVideo).not.toHaveBeenCalled();
    expect(mockCreateVideoPostRemote).not.toHaveBeenCalled();
  });

  it("keeps a video 5xx retryable and never calls the post endpoint", async () => {
    mockInitVideo.mockRejectedValue(apiError(500, "HTTP"));

    const error = (await catchError(publish())) as PublishError;

    expect(error.code).toBe("SERVER");
    expect(error.retryable).toBe(true);
    expect(error.stage).toBe("video");
    expect(mockInitVideo).toHaveBeenCalledTimes(1);
    expect(mockCreateVideoPostRemote).not.toHaveBeenCalled();
  });

  it("maps a network drop on the post step to NETWORK and keeps the draft", async () => {
    mockCreateVideoPostRemote.mockRejectedValue(apiError(0, "NETWORK"));

    const error = (await catchError(publish())) as PublishError;

    expect(error.code).toBe("NETWORK");
    expect(error.retryable).toBe(true);
    expect(error.stage).toBe("post");
    expect(mockCreateVideoPostRemote).toHaveBeenCalledTimes(1);
  });

  it("retries an invalid post response exactly once then fails with PARSE", async () => {
    mockCreateVideoPostRemote.mockResolvedValue(null);

    const error = (await catchError(publish())) as PublishError;

    expect(error.code).toBe("PARSE");
    expect(error.retryable).toBe(true);
    expect(mockCreateVideoPostRemote).toHaveBeenCalledTimes(2);
  });
});

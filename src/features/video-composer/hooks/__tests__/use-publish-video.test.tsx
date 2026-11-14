/**
 * P2 publish hook: progress/status, upload checkpoints, canonical write on
 * success, and feed invalidate when the post hydrate fails.
 */

import { act, renderHook } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { AppStateStatus } from "react-native";

import { createQueryClient } from "@/shared/query/query-client";
import { getPostData } from "@/entities/post";

import { PublishError } from "../../api/publish";
import { createVideoDraft } from "../../lib/draft-schema";
import type { VideoDraftSource } from "../../types";
import { usePublishVideo } from "../use-publish-video";

const mockPublishVideoDraft = jest.fn();

jest.mock("react-native-skia-webgpu-video", () => ({
  drawVideoFrame: jest.fn(),
  configureVideoMemory: jest.fn(),
  exportVideoComposition: jest.fn(),
  getVideoResourceStats: jest.fn(),
}));

jest.mock("../../api/publish", () => {
  class MockPublishError extends Error {
    code: string;
    retryable: boolean;
    httpStatus: number | null;
    retryAfterSeconds: number | null;
    stage: string;

    constructor(code: string, options: Record<string, unknown> = {}) {
      super(typeof options.message === "string" ? options.message : code);
      this.name = "PublishError";
      this.code = code;
      this.retryable = options.retryable === true;
      this.httpStatus =
        typeof options.httpStatus === "number" ? options.httpStatus : null;
      this.retryAfterSeconds =
        typeof options.retryAfterSeconds === "number"
          ? options.retryAfterSeconds
          : null;
      this.stage = typeof options.stage === "string" ? options.stage : "post";
    }
  }

  return {
    PublishError: MockPublishError,
    isPublishError: (error: unknown) => error instanceof MockPublishError,
    publishVideoDraft: (...args: unknown[]) => mockPublishVideoDraft(...args),
  };
});

jest.mock("@/shared/analytics", () => ({
  ANALYTICS_EVENTS: {
    videoPublishStarted: "video_publish_started",
    videoPublishSucceeded: "video_publish_succeeded",
    videoPublishFailed: "video_publish_failed",
  },
  trackEvent: jest.fn(),
}));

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

function draft() {
  return createVideoDraft({
    userId: USER_ID,
    source: SOURCE,
    trim: { startMs: 0, endMs: 10_000 },
    id: DRAFT_ID,
    clientPostId: CLIENT_ID,
    now: new Date("2026-11-09T09:00:00.000Z"),
  });
}

function wrapper(qc: ReturnType<typeof createQueryClient>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

describe("usePublishVideo", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("publishes with progress, checkpoints, and writes the canonical post", async () => {
    const qc = createQueryClient();
    const checkpoint = jest.fn();
    const onSuccess = jest.fn();
    const created = {
      id: "p-1",
      authorId: USER_ID,
      body: "Hello",
      media: [],
      likeCount: 0,
      likedByMe: false,
      visibilityScope: "PUBLIC",
      createdAt: "2026-11-09T10:00:00.000Z",
    };
    mockPublishVideoDraft.mockImplementation(async (input: {
      onProgress?: (progress: { stage: string; percent: number }) => void;
      onCheckpoint?: (patch: unknown) => unknown;
    }) => {
      input.onProgress?.({ stage: "cover", percent: 90 });
      await input.onCheckpoint?.({ coverMediaId: "med_cover" });
      input.onProgress?.({ stage: "upload", percent: 93 });
      input.onProgress?.({ stage: "processing", percent: 98 });
      input.onProgress?.({ stage: "post", percent: 99 });
      return { postId: "p-1", post: created };
    });

    let listener: ((state: AppStateStatus) => void) | null = null;
    const { result } = await renderHook(
      () =>
        usePublishVideo({
          draft: draft(),
          checkpoint,
          onSuccess,
          subscribeAppState: (next) => {
            listener = next;
            return () => {
              listener = null;
            };
          },
        }),
      { wrapper: wrapper(qc) },
    );

    let outcome: unknown = null;
    await act(async () => {
      outcome = await result.current.publish("/data/export.mp4", "/data/cover.jpg");
    });

    expect(outcome).toEqual({ postId: "p-1", post: created });
    expect(result.current.status).toBe("succeeded");
    expect(result.current.progress).toBe(100);
    expect(result.current.error).toBeNull();
    expect(checkpoint).toHaveBeenCalledWith({ coverMediaId: "med_cover" });
    expect(getPostData(qc, "p-1")).toEqual(created);
    expect(onSuccess).toHaveBeenCalledWith({ postId: "p-1", post: created });
    expect(listener).not.toBeNull();
  });

  it("invalidates the feed when create succeeds but hydrate fails", async () => {
    const qc = createQueryClient();
    const invalidate = jest.spyOn(qc, "invalidateQueries");
    mockPublishVideoDraft.mockResolvedValue({ postId: "p-9", post: null });

    const { result } = await renderHook(
      () => usePublishVideo({ draft: draft() }),
      { wrapper: wrapper(qc) },
    );

    await act(async () => {
      await result.current.publish("/data/export.mp4", "/data/cover.jpg");
    });

    expect(result.current.status).toBe("succeeded");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["feed"] });
    invalidate.mockRestore();
  });

  it("surfaces a typed publish failure without busy state", async () => {
    const qc = createQueryClient();
    mockPublishVideoDraft.mockRejectedValue(
      new PublishError("RATE_LIMITED", {
        retryable: true,
        httpStatus: 429,
        retryAfterSeconds: 42,
        stage: "video",
      }),
    );

    const { result } = await renderHook(
      () => usePublishVideo({ draft: draft() }),
      { wrapper: wrapper(qc) },
    );

    await act(async () => {
      await result.current.publish("/data/export.mp4", "/data/cover.jpg");
    });

    expect(result.current.status).toBe("failed");
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toMatchObject({
      code: "RATE_LIMITED",
      retryable: true,
      retryAfterSeconds: 42,
      stage: "video",
    });
  });
});

/**
 * VC1.6 export hook: silent composition, progress, cancel/background, storage
 * guard, cover retry, and the single-export queue.
 */

import { act, renderHook } from "@testing-library/react-native";
import type { AppStateStatus } from "react-native";

import { createVideoDraft } from "../../lib/draft-schema";
import { buildUserKey, draftPaths } from "../../lib/paths";
import type { VideoDraftSource } from "../../types";
import {
  useExport,
  type ExportArguments,
  type ExportEngine,
  type ExportFileSystem,
  type MediaPipelineLike,
  type UseExportOptions,
} from "../use-export";

jest.mock("react-native-skia-webgpu-video", () => ({
  drawVideoFrame: jest.fn(),
  configureVideoMemory: jest.fn(),
  exportVideoComposition: jest.fn(),
  getVideoResourceStats: jest.fn(() => ({
    budget: null,
    native: null,
    backend: null,
  })),
}));

jest.mock("../../lib/overlay-assets", () => ({
  buildOverlayResources: jest.fn(() => ({
    width: 1080,
    height: 1920,
    shortSide: 1080,
    text: {},
    stickers: {},
    drawing: null,
    stickerPaint: {},
    opacityPaint: {},
  })),
}));

jest.mock("@/shared/analytics", () => ({
  ANALYTICS_EVENTS: {
    videoExportStarted: "video_export_started",
    videoExportSucceeded: "video_export_succeeded",
    videoExportFailed: "video_export_failed",
    videoExportCancelled: "video_export_cancelled",
  },
  trackEvent: jest.fn(),
}));

const ROOT = "/data/Documents";
const USER_ID = "user_1";
const DRAFT_ID = "11111111-1111-4111-8111-111111111111";
const CLIENT_ID = "22222222-2222-4222-8222-222222222222";
const EIGHT_GB = 8 * 1024 ** 3;

const SOURCE: VideoDraftSource = {
  path: "/data/Documents/source.mp4",
  mimeType: "video/mp4",
  width: 1920,
  height: 1080,
  durationMs: 37_000,
  fileSize: 48_000_000,
  rotationDegrees: 0,
  codec: "h264",
  bitDepth: 8,
  isHdr: false,
  hasAudio: true,
};

function abortError(): Error {
  const error = new Error("Export aborted");
  error.name = "AbortError";
  return error;
}

type FakeFileSystem = {
  fs: ExportFileSystem;
  files: Map<string, number>;
};

function createFakeFileSystem(): FakeFileSystem {
  const files = new Map<string, number>();
  const fs: ExportFileSystem = {
    async ensureDirectory() {
      // Directories are implicit in the fake.
    },
    async exists(uri) {
      return files.has(uri);
    },
    async deleteFile(uri) {
      files.delete(uri);
    },
    async moveFile(fromUri, toUri) {
      const size = files.get(fromUri);
      if (size === undefined) throw new Error(`Missing temp file ${fromUri}`);
      files.delete(fromUri);
      files.set(toUri, size);
    },
    sizeOf(uri) {
      return files.get(uri) ?? 0;
    },
  };
  return { fs, files };
}

type EngineMode = "resolve" | "pending" | "reject";

function createEngine(
  files: Map<string, number>,
  {
    mode = "resolve",
    outputBytes = 4_000_000,
  }: { mode?: EngineMode; outputBytes?: number } = {},
): ExportEngine {
  const exportVideoComposition = jest.fn(
    (args: ExportArguments): Promise<void> => {
      if (mode === "reject") {
        return Promise.reject(new Error("engine failed"));
      }
      if (mode === "pending") {
        return new Promise<void>((_resolve, reject) => {
          if (args.abortSignal?.aborted) {
            reject(abortError());
            return;
          }
          args.abortSignal?.addEventListener(
            "abort",
            () => reject(abortError()),
            { once: true },
          );
        });
      }
      args.onProgress?.({ framesCompleted: 15, nbFrames: 30 });
      files.set(args.outPath, outputBytes);
      return Promise.resolve();
    },
  );

  return {
    exportVideoComposition,
    configureVideoMemory: jest.fn(),
    getVideoResourceStats: jest.fn(() => ({
      budget: { currentBytes: 10, maxBytes: 100 },
    })),
  };
}

function createPipeline(
  files: Map<string, number>,
  { fail = false }: { fail?: boolean } = {},
): MediaPipelineLike {
  return {
    generateThumbnail: jest.fn(async (options) => {
      if (fail) throw new Error("cover failed");
      files.set(options.outputPath, 200_000);
      return {
        width: options.maxWidth,
        height: options.maxHeight,
        fileSize: 200_000,
      };
    }),
  };
}

function createDraft() {
  return createVideoDraft({
    userId: USER_ID,
    source: SOURCE,
    trim: { startMs: 5_000, endMs: 15_000 },
    id: DRAFT_ID,
    clientPostId: CLIENT_ID,
    now: new Date("2026-11-08T09:00:00.000Z"),
  });
}

type Setup = {
  options: UseExportOptions;
  files: Map<string, number>;
  engine: ExportEngine;
  saveExport: jest.Mock;
  paths: ReturnType<typeof draftPaths>;
  notifyAppState: (state: AppStateStatus) => void;
};

function setup(
  overrides: Partial<UseExportOptions> = {},
  engineMode: EngineMode = "resolve",
  { coverFails = false }: { coverFails?: boolean } = {},
): Setup {
  const paths = draftPaths(ROOT, buildUserKey(USER_ID), DRAFT_ID);
  const { fs, files } = createFakeFileSystem();
  const engine = createEngine(files, { mode: engineMode });
  const saveExport = jest.fn().mockResolvedValue(null);
  let listener: ((state: AppStateStatus) => void) | null = null;

  const options: UseExportOptions = {
    draft: createDraft(),
    paths,
    saveExport,
    engine,
    fileSystem: fs,
    mediaPipeline: createPipeline(files, { fail: coverFails }),
    getAvailableDiskSpace: () => EIGHT_GB,
    totalMemory: EIGHT_GB,
    now: () => new Date("2026-11-08T10:00:00.000Z"),
    subscribeAppState: (next) => {
      listener = next;
      return () => {
        listener = null;
      };
    },
    ...overrides,
  };

  return {
    options,
    files,
    engine,
    saveExport,
    paths,
    notifyAppState: (state) => listener?.(state),
  };
}

describe("useExport", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("exports with original audio, moves the temp file, and saves a ready cover", async () => {
    const { options, files, engine, saveExport, paths } = setup();
    const { result } = await renderHook(() => useExport(options));

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe("ready");
    expect(result.current.progress).toBe(1);
    expect(result.current.error).toBeNull();

    expect(files.has(paths.exportTmp)).toBe(false);
    expect(files.has(paths.coverTmp)).toBe(false);
    expect(files.get(paths.exportFile)).toBe(4_000_000);
    expect(files.get(paths.cover)).toBe(200_000);

    const args = (engine.exportVideoComposition as jest.Mock).mock
      .calls[0]?.[0] as ExportArguments;
    expect(args.audioBitRate).toBe(128_000);
    expect(args.audioSampleRate).toBe(44_100);
    expect(args.audioChannelCount).toBe(2);
    expect(args.videoComposition.items).toHaveLength(1);
    expect(args.videoComposition.items[0]).toMatchObject({
      id: "main",
      audio: { volume: 1 },
      startTime: 5,
      duration: 10,
    });

    expect(args.width).toBe(1920);
    expect(args.height).toBe(1080);
    expect(saveExport).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "ready",
        path: paths.exportFile,
        width: 1920,
        height: 1080,
        durationMs: 10_000,
        fileSize: 4_000_000,
        createdAt: "2026-11-08T10:00:00.000Z",
      }),
    );
  });

  it("exports silent when no track is audible", async () => {
    const silentDraft = {
      ...createDraft(),
      audio: { originalVolume: 0, music: null, voice: null },
    };
    const { options, engine } = setup({ draft: silentDraft });
    const { result } = await renderHook(() => useExport(options));

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe("ready");
    const args = (engine.exportVideoComposition as jest.Mock).mock
      .calls[0]?.[0] as ExportArguments;
    expect(args.audioBitRate).toBeUndefined();
    expect(args.videoComposition.items[0]).toMatchObject({ audio: false });
  });

  it("includes mixed music and voice items when the audio gate is on", async () => {
    const mixedDraft = {
      ...createDraft(),
      audio: {
        originalVolume: 0.6,
        music: {
          trackId: "dev-01",
          name: "Morning Light",
          path: "/data/Documents/music.m4a",
          durationMs: 12_000,
          volume: 0.8,
        },
        voice: {
          path: "/data/Documents/voice.m4a",
          durationMs: 8_000,
          volume: 1,
        },
      },
    };
    const { options, engine } = setup({ draft: mixedDraft });
    const { result } = await renderHook(() => useExport(options));

    await act(async () => {
      await result.current.start();
    });

    const args = (engine.exportVideoComposition as jest.Mock).mock
      .calls[0]?.[0] as ExportArguments;
    expect(args.audioBitRate).toBe(128_000);
    expect(args.videoComposition.items[0]).toMatchObject({
      audio: { volume: 0.6 },
    });
    expect(
      args.videoComposition.items.filter((item) => item.kind === "audio"),
    ).toHaveLength(2);
  });

  it("blocks the export when free storage is below the guard", async () => {
    const { options, engine, saveExport } = setup({
      getAvailableDiskSpace: () => 0,
    });
    const { result } = await renderHook(() => useExport(options));

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe("failed");
    expect(result.current.error?.code).toBe("STORAGE_LOW");
    expect(engine.exportVideoComposition).not.toHaveBeenCalled();
    expect(saveExport).not.toHaveBeenCalled();
  });

  it("treats a user cancel as EXPORT_CANCELLED and keeps the draft", async () => {
    const { options, files, saveExport, paths } = setup({}, "pending");
    const { result } = await renderHook(() => useExport(options));

    let pending: Promise<unknown> | undefined;
    await act(async () => {
      pending = result.current.start();
      await Promise.resolve();
    });
    expect(result.current.status).toBe("exporting");

    await act(async () => {
      result.current.cancel();
      await pending;
    });

    expect(result.current.status).toBe("cancelled");
    expect(result.current.error?.code).toBe("EXPORT_CANCELLED");
    expect(saveExport).not.toHaveBeenCalled();
    expect(files.has(paths.exportTmp)).toBe(false);
  });

  it("aborts with an interrupted message when the app backgrounds", async () => {
    const { options, notifyAppState } = setup({}, "pending");
    const { result } = await renderHook(() => useExport(options));

    let pending: Promise<unknown> | undefined;
    await act(async () => {
      pending = result.current.start();
      await Promise.resolve();
    });

    await act(async () => {
      notifyAppState("background");
      await pending;
    });

    expect(result.current.status).toBe("interrupted");
    expect(result.current.error?.code).toBe("EXPORT_INTERRUPTED");
  });

  it("retries the cover once, then fails and removes the export", async () => {
    const { options, files, saveExport, paths } = setup(
      {},
      "resolve",
      { coverFails: true },
    );
    const { result } = await renderHook(() => useExport(options));

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe("failed");
    expect(result.current.error?.code).toBe("COVER_FAILED");
    expect(files.has(paths.exportFile)).toBe(false);
    expect(files.has(paths.cover)).toBe(false);
    expect(saveExport).not.toHaveBeenCalled();
    const pipeline = options.mediaPipeline as MediaPipelineLike;
    expect(pipeline.generateThumbnail).toHaveBeenCalledTimes(2);
  });

  it("rejects a second export while one is active", async () => {
    const { options } = setup({}, "pending");
    const { result } = await renderHook(() => useExport(options));

    let pending: Promise<unknown> | undefined;
    await act(async () => {
      pending = result.current.start();
      await Promise.resolve();
    });

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe("exporting");
    expect(result.current.error?.code).toBe("EXPORT_BUSY");

    await act(async () => {
      result.current.cancel();
      await pending;
    });
  });
});

/**
 * VC1.6 composition math, export options, memory tiers, and the pure frame
 * drawer. The native engine is mocked; no Skia surface is created.
 */

import type { FrameDrawer } from "react-native-skia-webgpu-video";

import type { VideoDraftAudio, VideoDraftTrim } from "../../types";
import { VideoComposerError } from "../errors";
import {
  EXPORT_HEIGHT,
  EXPORT_WIDTH,
  SILENT_AUDIO,
  assertExportFileSize,
  buildComposition,
  buildExportOptions,
  createDrawFrame,
  durationBucket,
  elapsedBucket,
  ageBucket,
  ensureVideoMemoryConfigured,
  hasAudibleAudio,
  resetVideoMemoryConfigurationForTests,
  resolutionBucket,
  resolveExportAudio,
  resolvePreviewMaxLongSide,
  resolveVideoMemoryBudget,
  sizeBucket,
  toEnginePath,
} from "../composition";

jest.mock("react-native-skia-webgpu-video", () => ({
  drawVideoFrame: jest.fn(),
  configureVideoMemory: jest.fn(),
}));

const engineMock = jest.requireMock("react-native-skia-webgpu-video") as {
  drawVideoFrame: jest.Mock;
  configureVideoMemory: jest.Mock;
};

const TRIM: VideoDraftTrim = { startMs: 10_000, endMs: 20_000 };

function audio(overrides: Partial<VideoDraftAudio> = {}): VideoDraftAudio {
  return { ...SILENT_AUDIO, ...overrides };
}

describe("buildComposition", () => {
  it("maps the trim window to a silent main item", () => {
    const composition = buildComposition({
      sourcePath: "/data/source.mp4",
      trim: TRIM,
      audio: SILENT_AUDIO,
    });

    expect(composition.duration).toBe(10);
    expect(composition.lazyDecoders).toBe(true);
    expect(composition.framePixelFormat).toBe("yuv");
    expect(composition.items).toEqual([
      {
        id: "main",
        kind: "video",
        path: "/data/source.mp4",
        compositionStartTime: 0,
        startTime: 10,
        duration: 10,
        maxLongSide: 1920,
        audio: false,
      },
    ]);
  });

  it("passes the original volume when it is audible", () => {
    const composition = buildComposition({
      sourcePath: "/data/source.mp4",
      trim: TRIM,
      audio: audio({ originalVolume: 0.5 }),
    });

    expect(composition.items[0]).toMatchObject({
      audio: { volume: 0.5 },
    });
  });

  it("loops music up to the composition duration", () => {
    const composition = buildComposition({
      sourcePath: "/data/source.mp4",
      trim: { startMs: 0, endMs: 30_000 },
      audio: audio({
        music: {
          trackId: "soft",
          name: "Soft",
          path: "/data/music.m4a",
          durationMs: 12_000,
          volume: 0.8,
        },
      }),
    });

    const music = composition.items.filter(
      (item) => item.kind === "audio",
    );
    expect(music).toHaveLength(3);
    expect(music[0]).toMatchObject({
      id: "music-0",
      compositionStartTime: 0,
      startTime: 0,
      duration: 12,
      volume: 0.8,
    });
    expect(music[1]).toMatchObject({
      id: "music-1",
      compositionStartTime: 12,
      duration: 12,
    });
    expect(music[2]).toMatchObject({
      id: "music-2",
      compositionStartTime: 24,
      duration: 6,
    });
  });

  it("caps music loops at eight items", () => {
    const composition = buildComposition({
      sourcePath: "/data/source.mp4",
      trim: { startMs: 0, endMs: 60_000 },
      audio: audio({
        music: {
          trackId: "short",
          name: "Short",
          path: "/data/music.m4a",
          durationMs: 1_000,
          volume: 1,
        },
      }),
    });

    expect(
      composition.items.filter((item) => item.kind === "audio"),
    ).toHaveLength(8);
  });

  it("clamps voice-over to the composition duration", () => {
    const composition = buildComposition({
      sourcePath: "/data/source.mp4",
      trim: TRIM,
      audio: audio({
        voice: { path: "/data/voice.m4a", durationMs: 20_000, volume: 1 },
      }),
    });

    const voice = composition.items.find((item) => item.id === "voice");
    expect(voice).toMatchObject({
      kind: "audio",
      compositionStartTime: 0,
      startTime: 0,
      duration: 10,
    });
  });

  it("rejects an empty trim window", () => {
    expect(() =>
      buildComposition({
        sourcePath: "/data/source.mp4",
        trim: { startMs: 5_000, endMs: 5_000 },
        audio: SILENT_AUDIO,
      }),
    ).toThrow(VideoComposerError);
  });
});

describe("hasAudibleAudio", () => {
  it("detects original, music, and voice tracks", () => {
    expect(hasAudibleAudio(audio())).toBe(false);
    expect(hasAudibleAudio(audio({ originalVolume: 0.1 }))).toBe(true);
    expect(
      hasAudibleAudio(
        audio({
          music: {
            trackId: "soft",
            name: "Soft",
            path: "/data/music.m4a",
            durationMs: 12_000,
            volume: 0.8,
          },
        }),
      ),
    ).toBe(true);
    expect(
      hasAudibleAudio(
        audio({
          voice: { path: "/data/voice.m4a", durationMs: 12_000, volume: 1 },
        }),
      ),
    ).toBe(true);
  });

  it("treats zero-volume or empty tracks as silent", () => {
    expect(
      hasAudibleAudio(
        audio({
          music: {
            trackId: "soft",
            name: "Soft",
            path: "/data/music.m4a",
            durationMs: 12_000,
            volume: 0,
          },
          voice: { path: "/data/voice.m4a", durationMs: 12_000, volume: 0 },
        }),
      ),
    ).toBe(false);
  });

  it("keeps the multi-track resolve split available for the gate fallback", () => {
    const input = audio({ originalVolume: 0.5 });
    expect(resolveExportAudio(input)).toBe(input);
  });
});

describe("buildExportOptions", () => {
  it("builds the silent 1080×1920 H.264 profile", () => {
    const options = buildExportOptions("/tmp/out.mp4", false);

    expect(options).toEqual({
      outPath: "/tmp/out.mp4",
      width: EXPORT_WIDTH,
      height: EXPORT_HEIGHT,
      frameRate: 30,
      bitRate: 8_000_000,
      codec: "h264",
    });
  });

  it("adds audio options only when requested", () => {
    const options = buildExportOptions("/tmp/out.mp4", true);

    expect(options).toMatchObject({
      audioBitRate: 128_000,
      audioSampleRate: 44_100,
      audioChannelCount: 2,
    });
  });
});

describe("createDrawFrame", () => {
  it("clears to black and draws the main frame with the chosen fit", () => {
    const drawFrame = createDrawFrame("contain") as FrameDrawer;
    const canvas = { clear: jest.fn() };
    const frame = { id: 1 };

    drawFrame({
      canvas: canvas as never,
      context: undefined,
      videoComposition: buildComposition({
        sourcePath: "/data/source.mp4",
        trim: TRIM,
        audio: SILENT_AUDIO,
      }),
      currentTime: 0,
      frames: { main: frame as never },
      width: 1080,
      height: 1920,
    });

    expect(canvas.clear).toHaveBeenCalledTimes(1);
    const color = canvas.clear.mock.calls[0]?.[0] as Float32Array;
    expect(Array.from(color)).toEqual([0, 0, 0, 1]);
    expect(engineMock.drawVideoFrame).toHaveBeenCalledWith(
      canvas,
      frame,
      { x: 0, y: 0, width: 1080, height: 1920 },
      { fit: "contain" },
    );
  });

  it("flips the video layer once for front-camera sources", () => {
    const drawFrame = createDrawFrame("cover", null, true) as FrameDrawer;
    const canvas = {
      clear: jest.fn(),
      save: jest.fn(),
      translate: jest.fn(),
      scale: jest.fn(),
      restore: jest.fn(),
    };
    const frame = { id: 1 };

    drawFrame({
      canvas: canvas as never,
      context: undefined,
      videoComposition: buildComposition({
        sourcePath: "/data/source.mp4",
        trim: TRIM,
        audio: SILENT_AUDIO,
      }),
      currentTime: 0,
      frames: { main: frame as never },
      width: 1080,
      height: 1920,
    });

    // Mirror wraps only the video draw; overlays are drawn afterwards.
    expect(canvas.save).toHaveBeenCalledTimes(1);
    expect(canvas.translate).toHaveBeenCalledWith(1080, 0);
    expect(canvas.scale).toHaveBeenCalledWith(-1, 1);
    expect(engineMock.drawVideoFrame).toHaveBeenCalledWith(
      canvas,
      frame,
      { x: 0, y: 0, width: 1080, height: 1920 },
      { fit: "cover" },
    );
    expect(canvas.restore).toHaveBeenCalledTimes(1);
  });

  it("does not flip back-camera sources", () => {
    const drawFrame = createDrawFrame("cover", null, false) as FrameDrawer;
    const canvas = {
      clear: jest.fn(),
      save: jest.fn(),
      translate: jest.fn(),
      scale: jest.fn(),
      restore: jest.fn(),
    };
    const frame = { id: 1 };

    drawFrame({
      canvas: canvas as never,
      context: undefined,
      videoComposition: buildComposition({
        sourcePath: "/data/source.mp4",
        trim: TRIM,
        audio: SILENT_AUDIO,
      }),
      currentTime: 0,
      frames: { main: frame as never },
      width: 1080,
      height: 1920,
    });

    expect(canvas.save).not.toHaveBeenCalled();
    expect(canvas.translate).not.toHaveBeenCalled();
    expect(canvas.scale).not.toHaveBeenCalled();
    expect(engineMock.drawVideoFrame).toHaveBeenCalled();
  });
});

describe("export guards and buckets", () => {
  function expectCode(action: () => void, code: string): void {
    try {
      action();
      throw new Error("Expected an error");
    } catch (error) {
      expect(error).toMatchObject({ code });
    }
  }

  it("rejects empty and oversized exports", () => {
    expectCode(() => assertExportFileSize(0), "EXPORT_FAILED");
    expectCode(
      () => assertExportFileSize(100 * 1024 * 1024 + 1),
      "EXPORT_TOO_LARGE",
    );
    expect(() => assertExportFileSize(10 * 1024 * 1024)).not.toThrow();
  });

  it("resolves memory tiers", () => {
    expect(resolveVideoMemoryBudget(8 * 1024 ** 3)).toBe(256 * 1024 * 1024);
    expect(resolveVideoMemoryBudget(4 * 1024 ** 3)).toBe(192 * 1024 * 1024);
    expect(resolveVideoMemoryBudget(2 * 1024 ** 3)).toBe(128 * 1024 * 1024);
    expect(resolveVideoMemoryBudget(null)).toBe(192 * 1024 * 1024);
  });

  it("caps preview decoding by memory tier", () => {
    expect(resolvePreviewMaxLongSide(8 * 1024 ** 3)).toBe(1280);
    expect(resolvePreviewMaxLongSide(4 * 1024 ** 3)).toBe(1280);
    expect(resolvePreviewMaxLongSide(2 * 1024 ** 3)).toBe(960);
    expect(resolvePreviewMaxLongSide(null)).toBe(1280);
  });

  it("configures engine memory once per runtime", () => {
    resetVideoMemoryConfigurationForTests();
    engineMock.configureVideoMemory.mockClear();

    ensureVideoMemoryConfigured(8 * 1024 ** 3);
    ensureVideoMemoryConfigured(2 * 1024 ** 3);

    expect(engineMock.configureVideoMemory).toHaveBeenCalledTimes(1);
    expect(engineMock.configureVideoMemory).toHaveBeenCalledWith({
      maxBytes: 256 * 1024 * 1024,
    });
  });

  it("buckets duration, elapsed, and size for analytics", () => {
    expect(durationBucket(4_000)).toBe("<5s");
    expect(durationBucket(10_000)).toBe("5–15s");
    expect(durationBucket(20_000)).toBe("15–30s");
    expect(durationBucket(60_000)).toBe("30–60s");
    expect(elapsedBucket(120_000)).toBe(">120s");
    expect(sizeBucket(5 * 1024 * 1024)).toBe("<10MB");
    expect(sizeBucket(40 * 1024 * 1024)).toBe("30–60MB");
    expect(sizeBucket(80 * 1024 * 1024)).toBe(">60MB");
  });

  it("buckets source resolution and draft age", () => {
    expect(resolutionBucket(1080, 1920)).toBe("720–1080p");
    expect(resolutionBucket(2160, 3840)).toBe(">1080p");
    expect(resolutionBucket(480, 640)).toBe("≤480p");
    expect(ageBucket(Date.now() - 1_000)).toBe("<1h");
    expect(ageBucket(Date.now() - 3_600_000)).toBe("1–24h");
    expect(ageBucket(Date.now() - 2 * 86_400_000)).toBe("1–7d");
    expect(ageBucket(Date.now() - 8 * 86_400_000)).toBe(">7d");
  });

  it("strips file schemes for the engine", () => {
    expect(toEnginePath("file:///data/a%20b.mp4")).toBe("/data/a b.mp4");
    expect(toEnginePath("/data/a.mp4")).toBe("/data/a.mp4");
  });
});

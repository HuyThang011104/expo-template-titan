/**
 * VC3.1 audio copy helpers. Asset resolution and the filesystem are injected.
 */

import {
  DEFAULT_MUSIC_VOLUME_WITH_VOICE,
  DEFAULT_VOICE_VOLUME,
} from "../audio-config";
import {
  copyVoiceRecording,
  importMusicTrack,
  removeAudioFile,
  type AudioFilesDependencies,
} from "../audio-files";

function createDeps(
  overrides: Partial<AudioFilesDependencies> = {},
): AudioFilesDependencies & {
  copyFile: jest.Mock;
  moveFile: jest.Mock;
  deleteFile: jest.Mock;
  resolveAssetUri: jest.Mock;
} {
  return {
    resolveAssetUri: jest.fn(async () => "file:///bundle/dev-01.m4a"),
    copyFile: jest.fn(async () => undefined),
    moveFile: jest.fn(async () => undefined),
    deleteFile: jest.fn(async () => undefined),
    ...overrides,
  } as AudioFilesDependencies & {
    copyFile: jest.Mock;
    moveFile: jest.Mock;
    deleteFile: jest.Mock;
    resolveAssetUri: jest.Mock;
  };
}

describe("importMusicTrack", () => {
  it("copies the resolved module into the draft and stores metadata", async () => {
    const deps = createDeps();

    const music = await importMusicTrack("dev-01", "file:///draft/music.m4a", {
      hasVoice: true,
      deps,
    });

    expect(deps.resolveAssetUri).toHaveBeenCalledWith(1);
    expect(deps.copyFile).toHaveBeenCalledWith(
      "file:///bundle/dev-01.m4a",
      "file:///draft/music.m4a.tmp",
    );
    expect(deps.moveFile).toHaveBeenCalledWith(
      "file:///draft/music.m4a.tmp",
      "file:///draft/music.m4a",
    );
    expect(music).toMatchObject({
      trackId: "dev-01",
      name: "Morning Light",
      path: "file:///draft/music.m4a",
      durationMs: 20_000,
      volume: DEFAULT_MUSIC_VOLUME_WITH_VOICE,
    });
  });

  it("honours an existing volume when changing tracks", async () => {
    const deps = createDeps();
    const music = await importMusicTrack("dev-02", "file:///draft/music.m4a", {
      volume: 0.35,
      deps,
    });
    expect(music.volume).toBe(0.35);
  });

  it("rejects an unknown track", async () => {
    await expect(
      importMusicTrack("missing", "file:///draft/music.m4a", {
        deps: createDeps(),
      }),
    ).rejects.toMatchObject({ code: "MUSIC_COPY_FAILED" });
  });

  it("maps a copy failure to MUSIC_COPY_FAILED", async () => {
    const deps = createDeps({
      copyFile: jest.fn(async () => {
        throw new Error("disk full");
      }),
    });
    await expect(
      importMusicTrack("dev-01", "file:///draft/music.m4a", { deps }),
    ).rejects.toMatchObject({ code: "MUSIC_COPY_FAILED" });
  });
});

describe("copyVoiceRecording", () => {
  it("copies the recorder output and stores the duration", async () => {
    const deps = createDeps();
    const voice = await copyVoiceRecording(
      "file:///cache/voice.m4a",
      "file:///draft/voice.m4a",
      4_200,
      DEFAULT_VOICE_VOLUME,
      deps,
    );

    expect(deps.copyFile).toHaveBeenCalledWith(
      "file:///cache/voice.m4a",
      "file:///draft/voice.m4a.tmp",
    );
    expect(deps.moveFile).toHaveBeenCalledWith(
      "file:///draft/voice.m4a.tmp",
      "file:///draft/voice.m4a",
    );
    expect(voice).toEqual({
      path: "file:///draft/voice.m4a",
      durationMs: 4_200,
      volume: DEFAULT_VOICE_VOLUME,
    });
  });

  it("rejects an accidental tap shorter than 500 ms", async () => {
    const deps = createDeps();
    await expect(
      copyVoiceRecording(
        "file:///cache/voice.m4a",
        "file:///draft/voice.m4a",
        200,
        DEFAULT_VOICE_VOLUME,
        deps,
      ),
    ).rejects.toMatchObject({ code: "VOICE_TOO_SHORT" });
    expect(deps.copyFile).not.toHaveBeenCalled();
  });

  it("maps a copy failure to VOICE_RECORD_FAILED", async () => {
    const deps = createDeps({
      copyFile: jest.fn(async () => {
        throw new Error("copy failed");
      }),
    });
    await expect(
      copyVoiceRecording(
        "file:///cache/voice.m4a",
        "file:///draft/voice.m4a",
        2_000,
        DEFAULT_VOICE_VOLUME,
        deps,
      ),
    ).rejects.toMatchObject({ code: "VOICE_RECORD_FAILED" });
  });
});

describe("removeAudioFile", () => {
  it("deletes the file and swallows cleanup failures", async () => {
    const deps = createDeps();
    await removeAudioFile("file:///draft/music.m4a", deps);
    expect(deps.deleteFile).toHaveBeenCalledWith("file:///draft/music.m4a");

    const failing = createDeps({
      deleteFile: jest.fn(async () => {
        throw new Error("missing");
      }),
    });
    await expect(
      removeAudioFile("file:///draft/music.m4a", failing),
    ).resolves.toBeUndefined();
  });
});

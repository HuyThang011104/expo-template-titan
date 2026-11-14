/**
 * VC3.2 audio sheet: catalog copy, preview, remove, volumes, voice-over.
 * Native audio, files, and the recorder are mocked; no real playback.
 */

import { render, screen, userEvent } from "@testing-library/react-native";
import type { ReactNode } from "react";

import type { VideoDraft } from "../../types";
import { buildUserKey, draftPaths } from "../../lib/paths";
import { AudioSheet } from "../audio-sheet";

const mockPlayer = {
  play: jest.fn(),
  pause: jest.fn(),
  replace: jest.fn(),
};

const mockRecorder = {
  phase: "idle" as "idle" | "counting" | "recording" | "saving",
  start: jest.fn(),
  stop: jest.fn(),
  cancel: jest.fn(),
  options: null as null | {
    onRecorded: (uri: string, durationMs: number) => Promise<void>;
    onError?: (error: unknown) => void;
  },
};

const mockImportMusicTrack = jest.fn();
const mockCopyVoiceRecording = jest.fn();
const mockRemoveAudioFile = jest.fn(async (_uri: string) => undefined);
const mockTrackEvent = jest.fn();

jest.mock("expo-audio", () => ({
  useAudioPlayer: () => mockPlayer,
  useAudioPlayerStatus: () => ({ playing: false, didJustFinish: false }),
}));

jest.mock("@/shared/analytics", () => ({
  ANALYTICS_EVENTS: { videoMusicSelected: "video_music_selected" },
  trackEvent: (event: string, props?: unknown) =>
    mockTrackEvent(event, props),
}));

jest.mock("../../lib/audio-files", () => ({
  importMusicTrack: (
    trackId: string,
    destination: string,
    options?: unknown,
  ) => mockImportMusicTrack(trackId, destination, options),
  copyVoiceRecording: (
    source: string,
    destination: string,
    durationMs: number,
    volume: number,
  ) => mockCopyVoiceRecording(source, destination, durationMs, volume),
  removeAudioFile: (uri: string) => mockRemoveAudioFile(uri),
}));

jest.mock("../../hooks/use-audio-recorder", () => ({
  useVoiceRecorder: (options: typeof mockRecorder.options) => {
    mockRecorder.options = options;
    return {
      phase: mockRecorder.phase,
      countdown: 0,
      elapsedMs: 0,
      error: null,
      busy: mockRecorder.phase !== "idle",
      start: mockRecorder.start,
      stop: mockRecorder.stop,
      cancel: mockRecorder.cancel,
      clearError: jest.fn(),
    };
  },
}));

jest.mock("../volume-slider", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { Pressable, Text } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    VolumeSlider: ({
      label,
      onChange,
      testID,
    }: {
      label: string;
      value: number;
      onChange: (value: number) => void;
      testID: string;
    }) =>
      React.createElement(
        Pressable,
        { testID, onPress: () => onChange(0.5) },
        React.createElement(Text, null, label),
      ),
  };
});

jest.mock("@/shared/ui", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const {
    Pressable,
    ScrollView,
    Text: RNText,
    View,
  } = jest.requireActual<typeof import("react-native")>("react-native");
  const colors = new Proxy(
    {},
    { get: () => "#000000" },
  ) as Record<string, string>;
  const theme = {
    color: colors,
    space: [0, 4, 8, 12, 16, 20, 24],
    radius: { sm: 4, md: 8, full: 999 },
  };

  return {
    useTheme: () => theme,
    Text: ({ children }: { children: ReactNode }) =>
      React.createElement(RNText, null, children),
    Icon: () => null,
    Button: ({
      title,
      onPress,
      testID,
      disabled,
    }: {
      title: string;
      onPress: () => void;
      testID?: string;
      disabled?: boolean;
    }) =>
      React.createElement(
        Pressable,
        { onPress, testID, disabled },
        React.createElement(RNText, null, title),
      ),
    Sheet: ({
      visible,
      children,
      testID,
    }: {
      visible: boolean;
      children: ReactNode;
      testID?: string;
    }) =>
      visible
        ? React.createElement(
            View,
            { testID },
            React.createElement(ScrollView, null, children),
          )
        : null,
  };
});

const DRAFT_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "user_1";

function createDraft(overrides: Partial<VideoDraft> = {}): VideoDraft {
  return {
    schemaVersion: 1,
    id: DRAFT_ID,
    userId: USER_ID,
    clientPostId: "22222222-2222-4222-8222-222222222222",
    createdAt: "2026-11-09T09:00:00.000Z",
    updatedAt: "2026-11-09T09:00:00.000Z",
    lastStep: "edit",
    source: {
      path: "file:///source.mp4",
      mimeType: "video/mp4",
      width: 1080,
      height: 1920,
      durationMs: 30_000,
      fileSize: 10_000_000,
      rotationDegrees: 0,
      codec: "h264",
      bitDepth: 8,
      isHdr: false,
      hasAudio: true,
    },
    trim: { startMs: 0, endMs: 30_000 },
    cover: { timeMs: 0, custom: false },
    fit: "cover",
    overlays: { text: [], stickers: [], drawing: null },
    audio: { originalVolume: 1, music: null, voice: null },
    caption: "",
    export: null,
    coverMediaId: null,
    upload: null,
    ...overrides,
  };
}

const PATHS = draftPaths("/documents", buildUserKey(USER_ID), DRAFT_ID);

function renderSheet(
  draft: VideoDraft = createDraft(),
  onAudioChange = jest.fn(),
  visible = true,
) {
  return render(
    <AudioSheet
      visible={visible}
      onClose={jest.fn()}
      draft={draft}
      durationMs={draft.trim.endMs - draft.trim.startMs}
      paths={PATHS}
      onAudioChange={onAudioChange}
    />,
  );
}

describe("AudioSheet", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRecorder.phase = "idle";
    mockCopyVoiceRecording.mockResolvedValue({
      path: PATHS.voice,
      durationMs: 4_000,
      volume: 1,
    });
  });

  it("lists ten tracks and copies the selected track into the draft", async () => {
    const user = userEvent.setup();
    const onAudioChange = jest.fn();
    mockImportMusicTrack.mockResolvedValue({
      trackId: "dev-02",
      name: "Night Drive",
      path: PATHS.music,
      durationMs: 24_000,
      volume: 0.8,
    });

    await renderSheet(createDraft(), onAudioChange);

    expect(screen.getByTestId("video-audio-original-volume")).toBeTruthy();
    for (const id of ["dev-01", "dev-05", "dev-10"]) {
      expect(screen.getByTestId(`video-music-track-${id}`)).toBeTruthy();
    }

    await user.press(screen.getByTestId("video-music-track-dev-02"));

    expect(mockImportMusicTrack).toHaveBeenCalledWith("dev-02", PATHS.music, {
      hasVoice: false,
      volume: undefined,
    });
    expect(onAudioChange).toHaveBeenCalledWith(
      expect.objectContaining({
        music: expect.objectContaining({ trackId: "dev-02" }),
      }),
    );
    expect(mockTrackEvent).toHaveBeenCalledWith("video_music_selected", {
      trackId: "dev-02",
    });
  });

  it("previews and removes the selected track", async () => {
    const user = userEvent.setup();
    const onAudioChange = jest.fn();
    await renderSheet(
      createDraft({
        audio: {
          originalVolume: 1,
          music: {
            trackId: "dev-01",
            name: "Morning Light",
            path: PATHS.music,
            durationMs: 20_000,
            volume: 0.8,
          },
          voice: null,
        },
      }),
      onAudioChange,
    );

    await user.press(screen.getByTestId("video-music-preview"));
    expect(mockPlayer.replace).toHaveBeenCalled();
    expect(mockPlayer.play).toHaveBeenCalled();

    await user.press(screen.getByTestId("video-music-remove"));
    expect(mockRemoveAudioFile).toHaveBeenCalledWith(PATHS.music);
    expect(onAudioChange).toHaveBeenCalledWith(
      expect.objectContaining({ music: null }),
    );
  });

  it("updates original and music volumes", async () => {
    const user = userEvent.setup();
    const onAudioChange = jest.fn();
    await renderSheet(
      createDraft({
        audio: {
          originalVolume: 1,
          music: {
            trackId: "dev-01",
            name: "Morning Light",
            path: PATHS.music,
            durationMs: 20_000,
            volume: 0.8,
          },
          voice: null,
        },
      }),
      onAudioChange,
    );

    await user.press(screen.getByTestId("video-audio-original-volume"));
    expect(onAudioChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ originalVolume: 0.5 }),
    );

    await user.press(screen.getByTestId("video-music-volume"));
    expect(onAudioChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        music: expect.objectContaining({ volume: 0.5 }),
      }),
    );
  });

  it("copies a finished voice-over and lowers default music volume", async () => {
    const onAudioChange = jest.fn();
    await renderSheet(
      createDraft({
        audio: {
          originalVolume: 1,
          music: {
            trackId: "dev-01",
            name: "Morning Light",
            path: PATHS.music,
            durationMs: 20_000,
            volume: 0.8,
          },
          voice: null,
        },
      }),
      onAudioChange,
    );

    await mockRecorder.options?.onRecorded("file:///cache/voice.m4a", 4_000);

    expect(mockCopyVoiceRecording).toHaveBeenCalledWith(
      "file:///cache/voice.m4a",
      PATHS.voice,
      4_000,
      1,
    );
    expect(onAudioChange).toHaveBeenCalledWith(
      expect.objectContaining({
        voice: expect.objectContaining({ path: PATHS.voice }),
        music: expect.objectContaining({ volume: 0.5 }),
      }),
    );
  });

  it("starts recording at the composition duration", async () => {
    const user = userEvent.setup();
    await renderSheet();

    await user.press(screen.getByTestId("video-voice-record"));
    expect(mockRecorder.start).toHaveBeenCalledWith(30_000);
  });

  it("hides the original slider when the source has no audio", async () => {
    const draft = createDraft();
    draft.source = { ...draft.source, hasAudio: false };
    await renderSheet(draft);

    expect(screen.queryByTestId("video-audio-original-volume")).toBeNull();
    expect(screen.getByText("This clip has no audio.")).toBeTruthy();
  });
});



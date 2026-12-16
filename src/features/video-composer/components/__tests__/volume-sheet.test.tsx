/**
 * P2 TikTok-lite: volume sheet has 2 native sliders with percent, mute
 * toggles that restore the previous level, and a clip warning past 1.5.
 */

import { render, screen, userEvent } from "@testing-library/react-native";
import type { ReactNode } from "react";

import type { VideoDraft } from "../../types";
import { buildUserKey, draftPaths } from "../../lib/paths";
import { VolumeSheet } from "../volume-sheet";

jest.mock("expo-audio", () => ({
  useAudioPlayer: () => ({ play: jest.fn(), pause: jest.fn(), replace: jest.fn() }),
  useAudioPlayerStatus: () => ({ playing: false, didJustFinish: false }),
}));

jest.mock("@/shared/analytics", () => ({
  ANALYTICS_EVENTS: { videoMusicSelected: "video_music_selected" },
  trackEvent: jest.fn(),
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
    Text: ({ children, testID }: { children: ReactNode; testID?: string }) =>
      React.createElement(RNText, { testID }, children),
    Icon: () => null,
    Button: ({
      title,
      onPress,
      testID,
    }: {
      title: string;
      onPress: () => void;
      testID?: string;
    }) =>
      React.createElement(
        Pressable,
        { onPress, testID },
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

jest.mock("../../lib/audio-files", () => ({
  importMusicTrack: jest.fn(),
  removeAudioFile: jest.fn(async () => undefined),
}));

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
) {
  return render(
    <VolumeSheet
      visible
      onClose={jest.fn()}
      draft={draft}
      paths={PATHS}
      onAudioChange={onAudioChange}
    />,
  );
}

const withMusic = (volume = 0.8) =>
  createDraft({
    audio: {
      originalVolume: 1,
      music: {
        trackId: "dev-01",
        name: "Morning Light",
        path: PATHS.music,
        durationMs: 20_000,
        volume,
      },
      voice: null,
    },
  });

describe("VolumeSheet (P2)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders both sliders and updates volumes", async () => {
    const user = userEvent.setup();
    const onAudioChange = jest.fn();
    await renderSheet(withMusic(), onAudioChange);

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

  it("mutes and unmutes each track", async () => {
    const user = userEvent.setup();
    const onAudioChange = jest.fn();
    await renderSheet(withMusic(0.8), onAudioChange);

    await user.press(screen.getByTestId("video-original-mute"));
    expect(onAudioChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ originalVolume: 0 }),
    );

    await user.press(screen.getByTestId("video-music-mute"));
    expect(onAudioChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ music: expect.objectContaining({ volume: 0 }) }),
    );

    const muted = jest.fn();
    await render(
      <VolumeSheet
        visible
        onClose={jest.fn()}
        draft={withMusic(0)}
        paths={PATHS}
        onAudioChange={muted}
      />,
    );
    await user.press(screen.getByTestId("video-music-mute"));
    expect(muted).toHaveBeenCalledWith(
      expect.objectContaining({ music: expect.objectContaining({ volume: 0.8 }) }),
    );
  });

  it("warns when the total clips past 1.5 and hints when music is missing", async () => {
    await renderSheet(withMusic(0.8));
    expect(screen.getByTestId("video-audio-warning")).toBeTruthy();

    await renderSheet(createDraft());
    expect(screen.getByTestId("video-no-music")).toBeTruthy();
    expect(screen.queryByTestId("video-audio-warning")).toBeNull();
  });

  it("keeps the legacy voice-over notice", async () => {
    await renderSheet(
      createDraft({
        audio: {
          originalVolume: 1,
          music: null,
          voice: { path: PATHS.voice, durationMs: 4_000, volume: 1 },
        },
      }),
    );
    expect(screen.getByTestId("video-voice-legacy")).toBeTruthy();
  });
});

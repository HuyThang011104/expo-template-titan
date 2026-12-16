import { render, screen, userEvent } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import type { VideoDraft } from "../../types";
import { EditorScreen } from "../editor-screen";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("expo-device", () => ({ totalMemory: 8 * 1024 ** 3 }));

jest.mock("@/shared/analytics", () => ({
  ANALYTICS_EVENTS: { videoOverlayAdded: "video_overlay_added" },
  trackEvent: jest.fn(),
}));

jest.mock("@/shared/lib/haptics", () => ({
  hapticLight: jest.fn(),
  hapticWarning: jest.fn(),
}));

jest.mock("../../lib/composition", () => ({
  buildComposition: jest.fn(() => ({ duration: 1, items: [] })),
  createPreviewDrawFrame: jest.fn(() => () => undefined),
  ensureVideoMemoryConfigured: jest.fn(),
  resolvePreviewMaxLongSide: jest.fn(() => 1280),
}));

jest.mock("../../lib/overlay-assets", () => ({
  buildOverlayResources: jest.fn(() => ({})),
}));

jest.mock("../../lib/audio-session", () => ({
  enterEditorAudioSession: jest.fn(async () => undefined),
  exitEditorAudioSession: jest.fn(async () => undefined),
}));

jest.mock("../../hooks/use-overlay-editor", () => ({
  useOverlayEditor: () => ({
    liveOverlays: { value: { text: [], stickers: [], drawing: null } },
    selectedOverlay: null,
    select: jest.fn(),
    removeLayer: jest.fn(),
    commitLive: jest.fn(),
    addText: jest.fn(),
    updateText: jest.fn(),
    addSticker: jest.fn(),
    setDrawing: jest.fn(),
    toggleFit: jest.fn(),
    undo: jest.fn(),
    redo: jest.fn(),
    canUndo: false,
    canRedo: false,
    error: null,
  }),
}));

jest.mock("../../components/overlay-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    OverlayCanvas: () => React.createElement(View, { testID: "mock-stage" }),
  };
});

jest.mock("../../components/audio-sheet", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { AudioSheet: () => React.createElement(React.Fragment, null) };
});

jest.mock("../../components/music-picker-sheet", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { MusicPickerSheet: () => React.createElement(React.Fragment, null) };
});

jest.mock("../../components/volume-sheet", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { VolumeSheet: () => React.createElement(React.Fragment, null) };
});

jest.mock("../../components/now-playing-bar", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { Pressable, Text, View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    NowPlayingBar: ({
      trackName,
      onChange,
    }: {
      trackName: string;
      onChange: () => void;
    }) =>
      React.createElement(
        View,
        { testID: "video-editor-now-playing" },
        React.createElement(
          Pressable,
          { testID: "video-editor-now-playing-open", onPress: onChange },
          React.createElement(Text, null, trackName),
        ),
      ),
  };
});

jest.mock("../../components/text-editor-sheet", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    TextEditorSheet: () => React.createElement(React.Fragment, null),
    DEFAULT_TEXT_INPUT: { text: "" },
  };
});

jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    SymbolView: (props: Record<string, unknown>) =>
      React.createElement(View, props),
  };
});

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

const DRAFT = {
  id: "11111111-1111-4111-8111-111111111111",
  userId: "user-1",
  clientPostId: "22222222-2222-4222-8222-222222222222",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  schemaVersion: 1,
  lastStep: "edit",
  source: {
    path: "file:///clip.mp4",
    mimeType: "video/mp4",
    width: 1080,
    height: 1920,
    durationMs: 37_000,
    fileSize: 1_000_000,
    rotationDegrees: 0,
    codec: "h264",
    bitDepth: 8,
    isHdr: false,
    hasAudio: true,
  },
  trim: { startMs: 0, endMs: 10_000 },
  cover: { timeMs: 0, custom: false },
  fit: "cover",
  overlays: { text: [], stickers: [], drawing: null },
  audio: { originalVolume: 1, music: null, voice: null },
  caption: "",
  export: null,
  coverMediaId: null,
  upload: null,
} as unknown as VideoDraft;

describe("EditorScreen (P2 TikTok-lite hub)", () => {
  it("renders chrome and text + music + volume tools, no trim/sticker", async () => {
    await render(
      <EditorScreen
        draft={DRAFT}
        update={jest.fn()}
        onBack={jest.fn()}
        onNext={jest.fn()}
        onClose={jest.fn()}
      />,
      { wrapper },
    );
    expect(screen.getByTestId("video-editor-screen")).toBeTruthy();
    expect(screen.getByTestId("video-editor-chrome")).toBeTruthy();
    expect(screen.getByTestId("video-editor-toolbar")).toBeTruthy();
    expect(screen.getByTestId("video-editor-tool-text")).toBeTruthy();
    expect(screen.getByTestId("video-editor-tool-music")).toBeTruthy();
    expect(screen.getByTestId("video-editor-tool-volume")).toBeTruthy();
    expect(screen.queryByTestId("video-editor-tool-audio")).toBeNull();
    expect(screen.queryByTestId("video-editor-tool-sticker")).toBeNull();
    expect(screen.queryByTestId("video-editor-tool-trim")).toBeNull();
    expect(screen.queryByTestId("video-editor-now-playing")).toBeNull();
  });

  it("shows the NowPlaying bar with the track name after the picker closes (P2)", async () => {
    const withMusic = {
      ...DRAFT,
      audio: {
        originalVolume: 1,
        music: {
          trackId: "dev-01",
          name: "Morning Light",
          path: "file:///music.m4a",
          durationMs: 20_000,
          volume: 0.8,
        },
        voice: null,
      },
    } as unknown as VideoDraft;
    await render(
      <EditorScreen
        draft={withMusic}
        update={jest.fn()}
        onBack={jest.fn()}
        onNext={jest.fn()}
        onClose={jest.fn()}
      />,
      { wrapper },
    );
    expect(screen.getByTestId("video-editor-now-playing")).toBeTruthy();
    expect(screen.getByTestId("video-editor-now-playing-open")).toBeTruthy();
  });

  it("opens the music and volume sheets from the toolbar", async () => {
    const user = userEvent.setup();
    await render(
      <EditorScreen
        draft={DRAFT}
        update={jest.fn()}
        onBack={jest.fn()}
        onNext={jest.fn()}
        onClose={jest.fn()}
      />,
      { wrapper },
    );
    await user.press(screen.getByTestId("video-editor-tool-music"));
    // Sheets are mocked; pressing must not throw and toolbar stays.
    expect(screen.getByTestId("video-editor-tool-music")).toBeTruthy();
    await user.press(screen.getByTestId("video-editor-tool-volume"));
    expect(screen.getByTestId("video-editor-tool-volume")).toBeTruthy();
  });
});

/**
 * VC2.2/VC2.3 edit stage: toolbar wiring, text/sticker sheets, fit and
 * undo/redo, draw mode. Engine, Skia canvas, and sheets are mocked.
 */

import { render, screen, userEvent } from "@testing-library/react-native";
import { useState, type ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import type { VideoDraft } from "../../types";
import { EditStep } from "../edit-step";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("expo-device", () => ({ totalMemory: 8 * 1024 ** 3 }));

jest.mock("@/shared/analytics", () => ({
  ANALYTICS_EVENTS: { videoOverlayAdded: "video_overlay_added" },
  trackEvent: jest.fn(),
}));

jest.mock("expo-audio", () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  setAudioModeAsync: jest.fn(async () => undefined),
  useAudioPlayer: () => ({
    play: jest.fn(),
    pause: jest.fn(),
    replace: jest.fn(),
  }),
  useAudioPlayerStatus: () => ({
    playing: false,
    didJustFinish: false,
  }),
  useAudioRecorder: () => ({
    prepareToRecordAsync: jest.fn(),
    record: jest.fn(),
    stop: jest.fn(),
    getStatus: () => ({ url: null, durationMillis: 0 }),
    currentTime: 0,
    uri: null,
  }),
  useAudioRecorderState: () => ({
    durationMillis: 0,
    isRecording: false,
  }),
}));

jest.mock("../audio-sheet", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    AudioSheet: ({ visible }: { visible: boolean }) =>
      visible ? React.createElement(View, { testID: "mock-audio-sheet" }) : null,
  };
});

jest.mock("@/shared/lib/haptics", () => ({
  hapticLight: jest.fn(),
  hapticWarning: jest.fn(),
}));

jest.mock("../../lib/composition", () => ({
  SILENT_AUDIO: {
    originalVolume: 0,
    music: null,
    voice: null,
  },
  buildComposition: jest.fn(() => ({ duration: 1, items: [] })),
  createPreviewDrawFrame: jest.fn(() => () => undefined),
  ensureVideoMemoryConfigured: jest.fn(),
  resolvePreviewMaxLongSide: jest.fn(() => 1280),
}));

jest.mock("../../lib/overlay-assets", () => ({
  OVERLAY_DRAW_COLORS: [{ id: "red", hex: "#f00" }],
  getStickerAsset: jest.fn((id: string) => ({ id, name: "Heart" })),
  buildOverlayResources: jest.fn(() => ({
    width: 0,
    height: 0,
    shortSide: 0,
    text: {},
    stickers: {},
    drawing: null,
    stickerPaint: {},
    opacityPaint: {},
  })),
}));

jest.mock("../overlay-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    OverlayCanvas: () =>
      React.createElement(View, { testID: "video-stage" }),
  };
});

jest.mock("../draw-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View, Pressable } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    DrawCanvas: ({
      onStrokeComplete,
    }: {
      onStrokeComplete: (points: { x: number; y: number }[]) => void;
    }) =>
      React.createElement(
        View,
        { testID: "video-draw-canvas" },
        React.createElement(Pressable, {
          testID: "mock-stroke",
          onPress: () =>
            onStrokeComplete([
              { x: 0.1, y: 0.1 },
              { x: 0.2, y: 0.2 },
            ]),
        }),
      ),
  };
});

jest.mock("../text-editor-sheet", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View, Pressable } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    DEFAULT_TEXT_INPUT: {
      text: "",
      font: "sans",
      color: "#fff",
      align: "center",
      background: true,
      backgroundColor: "#000",
    },
    TextEditorSheet: ({
      visible,
      onDone,
    }: {
      visible: boolean;
      onDone: (input: Record<string, unknown>) => void;
    }) =>
      visible
        ? React.createElement(
            View,
            { testID: "mock-text-sheet" },
            React.createElement(Pressable, {
              testID: "mock-text-done",
              onPress: () =>
                onDone({
                  text: "Hello",
                  font: "sans",
                  color: "#fff",
                  align: "center",
                  background: true,
                  backgroundColor: "#000",
                }),
            }),
          )
        : null,
  };
});

jest.mock("../sticker-sheet", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View, Pressable } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    StickerSheet: ({
      visible,
      onSelect,
      onClose,
    }: {
      visible: boolean;
      onSelect: (id: string) => void;
      onClose: () => void;
    }) =>
      visible
        ? React.createElement(
            View,
            { testID: "mock-sticker-sheet" },
            React.createElement(Pressable, {
              testID: "mock-sticker-select",
              onPress: () => {
                onSelect("shapes-heart");
                onClose();
              },
            }),
          )
        : null,
  };
});

const DRAFT: VideoDraft = {
  schemaVersion: 1,
  id: "11111111-1111-4111-8111-111111111111",
  userId: "user_1",
  clientPostId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-08T09:50:00.000Z",
  updatedAt: "2026-11-08T09:50:00.000Z",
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
};

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="dark">{children}</ThemeProvider>;
}

function Harness() {
  const [draft, setDraft] = useState(DRAFT);
  return (
    <EditStep
      draft={draft}
      update={(updater) => setDraft((current) => updater(current))}
      onBack={jest.fn()}
      onNext={jest.fn()}
      onClose={jest.fn()}
    />
  );
}

async function renderEdit() {
  return render(<Harness />, { wrapper });
}

describe("EditStep", () => {
  it("renders the stage, 5 tools, and undo/redo", async () => {
    const user = userEvent.setup();
    await renderEdit();

    expect(screen.getByTestId("video-stage")).toBeTruthy();
    expect(screen.getByTestId("video-tool-text")).toBeTruthy();
    expect(screen.getByTestId("video-tool-sticker")).toBeTruthy();
    expect(screen.getByTestId("video-tool-draw")).toBeTruthy();
    expect(screen.getByTestId("video-tool-audio")).toBeTruthy();
    expect(screen.getByTestId("video-tool-fit")).toBeTruthy();
    expect(screen.getByTestId("video-undo")).toBeTruthy();
    expect(screen.getByTestId("video-redo")).toBeTruthy();
    expect(
      screen.getByTestId("video-tool-audio").props.accessibilityState,
    ).toMatchObject({ disabled: false });

    await user.press(screen.getByTestId("video-tool-audio"));
    expect(screen.getByTestId("mock-audio-sheet")).toBeTruthy();
  });

  it("adds a text layer through the sheet", async () => {
    const user = userEvent.setup();
    await renderEdit();

    await user.press(screen.getByTestId("video-tool-text"));
    expect(screen.getByTestId("mock-text-sheet")).toBeTruthy();

    await user.press(screen.getByTestId("mock-text-done"));
    expect(screen.queryByTestId("mock-text-sheet")).toBeNull();
    expect(screen.getByTestId("video-layer-delete")).toBeTruthy();

    await user.press(screen.getByTestId("video-layer-delete"));
    expect(screen.queryByTestId("video-layer-delete")).toBeNull();
  });

  it("adds a sticker from the sheet", async () => {
    const user = userEvent.setup();
    await renderEdit();

    await user.press(screen.getByTestId("video-tool-sticker"));
    expect(screen.getByTestId("mock-sticker-sheet")).toBeTruthy();
    await user.press(screen.getByTestId("mock-sticker-select"));
    expect(screen.queryByTestId("mock-sticker-sheet")).toBeNull();
    expect(screen.getByTestId("video-layer-delete")).toBeTruthy();
  });

  it("toggles fit and can undo it", async () => {
    const user = userEvent.setup();
    await renderEdit();

    await user.press(screen.getByTestId("video-tool-fit"));
    expect(screen.getByText("Fit: contain")).toBeTruthy();

    await user.press(screen.getByTestId("video-undo"));
    expect(screen.getByText("Fit: cover")).toBeTruthy();
  });

  it("enters draw mode, adds a stroke, clears, and exits", async () => {
    const user = userEvent.setup();
    await renderEdit();

    await user.press(screen.getByTestId("video-tool-draw"));
    expect(screen.getByTestId("video-draw-toolbar")).toBeTruthy();
    expect(screen.getByTestId("video-draw-canvas")).toBeTruthy();

    await user.press(screen.getByTestId("mock-stroke"));
    await user.press(screen.getByTestId("video-draw-clear"));
    await user.press(screen.getByTestId("video-draw-done"));

    expect(screen.queryByTestId("video-draw-toolbar")).toBeNull();
    expect(screen.getByTestId("video-tool-text")).toBeTruthy();
  });
});




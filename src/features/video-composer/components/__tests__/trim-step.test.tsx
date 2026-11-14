/**
 * VC1.5 trim step: next gating, cover sheet with composition-relative times,
 * and graceful thumbnail failure.
 */

import { render, screen, userEvent, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import type { VideoDraftSource } from "../../types";
import { TrimStep, type TrimStepProps } from "../trim-step";

jest.mock("expo-video", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  const player = {
    play: jest.fn(),
    pause: jest.fn(),
    muted: true,
    currentTime: 0,
    loop: false,
    status: "readyToPlay",
    generateThumbnailsAsync: jest.fn(),
  };
  return {
    useVideoPlayer: () => player,
    VideoView: (props: Record<string, unknown>) =>
      React.createElement(View, props),
    __player: player,
  };
});

jest.mock("expo-image", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Image: (props: Record<string, unknown>) =>
      React.createElement(View, props),
  };
});

jest.mock("@expo/ui/community/bottom-sheet", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  const BottomSheet = ({ children }: { children: ReactNode }) =>
    React.createElement(View, null, children);
  const BottomSheetView = ({ children }: { children: ReactNode }) =>
    React.createElement(View, null, children);
  return { __esModule: true, default: BottomSheet, BottomSheetView };
});

jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    SymbolView: (props: Record<string, unknown>) =>
      React.createElement(View, props),
  };
});

jest.mock("@/shared/lib/haptics", () => ({
  hapticLight: jest.fn(),
  hapticWarning: jest.fn(),
}));

const playerMock = (
  jest.requireMock("expo-video") as {
    __player: {
      generateThumbnailsAsync: jest.Mock;
      play: jest.Mock;
      pause: jest.Mock;
    };
  }
).__player;

const SOURCE: VideoDraftSource = {
  path: "file:///clip.mp4",
  mimeType: "video/mp4",
  width: 1080,
  height: 1920,
  durationMs: 37_000,
  fileSize: 10_000_000,
  rotationDegrees: 0,
  codec: "h264",
  bitDepth: 8,
  isHdr: false,
  hasAudio: true,
};

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

function props(overrides: Partial<TrimStepProps> = {}): TrimStepProps {
  return {
    source: SOURCE,
    trim: { startMs: 0, endMs: 37_000 },
    coverTimeMs: 0,
    coverCustom: false,
    onTrimChange: jest.fn(),
    onCoverChange: jest.fn(),
    onCoverCustomChange: jest.fn(),
    onNext: jest.fn(),
    onBack: jest.fn(),
    ...overrides,
  };
}

function thumbs(): { id: number }[] {
  return Array.from({ length: 10 }, (_, index) => ({ id: index }));
}

describe("TrimStep", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    playerMock.generateThumbnailsAsync.mockResolvedValue(thumbs());
  });

  it("disables Next when the window is shorter than one second", async () => {
    await render(
      <TrimStep {...props({ trim: { startMs: 0, endMs: 500 } })} />,
      { wrapper },
    );

    expect(screen.getByTestId("video-trim-handle-start")).toBeTruthy();
    expect(screen.getByTestId("video-trim-handle-end")).toBeTruthy();
    expect(screen.getByTestId("video-trim-next")).toBeDisabled();
  });

  it("enables Next for a valid window", async () => {
    const onNext = jest.fn();
    await render(<TrimStep {...props({ onNext })} />, { wrapper });

    const next = screen.getByTestId("video-trim-next");
    expect(next).toBeEnabled();

    await userEvent.setup().press(next);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("picks a cover frame relative to the composition", async () => {
    const onCoverChange = jest.fn();
    await render(
      <TrimStep
        {...props({
          trim: { startMs: 10_000, endMs: 20_000 },
          coverTimeMs: 500,
          onCoverChange,
        })}
      />,
      { wrapper },
    );

    const user = userEvent.setup();
    await user.press(screen.getByTestId("video-cover-button"));

    expect(await screen.findByTestId("video-cover-sheet")).toBeTruthy();
    const frame = await screen.findByTestId("video-cover-frame-0");
    await user.press(frame);

    expect(onCoverChange).toHaveBeenCalledWith(500);
  });

  it("returns to the system frame without picking a cover", async () => {
    const onCoverCustomChange = jest.fn();
    await render(
      <TrimStep {...props({ coverCustom: true, onCoverCustomChange })} />,
      { wrapper },
    );

    const user = userEvent.setup();
    await user.press(screen.getByTestId("video-cover-button"));
    expect(await screen.findByTestId("video-cover-sheet")).toBeTruthy();
    await user.press(screen.getByTestId("video-cover-system"));

    expect(onCoverCustomChange).toHaveBeenCalledWith(false);
  });

  it("keeps trimming usable when thumbnails fail", async () => {
    playerMock.generateThumbnailsAsync.mockRejectedValue(
      new Error("no thumbnails"),
    );

    await render(<TrimStep {...props()} />, { wrapper });

    await waitFor(() => {
      expect(playerMock.generateThumbnailsAsync).toHaveBeenCalled();
    });
    expect(screen.getByTestId("video-trim-handle-start")).toBeTruthy();
    expect(screen.getByTestId("video-trim-next")).toBeEnabled();
    expect(screen.getByTestId("video-cover-button")).toBeTruthy();
  });
});

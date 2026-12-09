/**
 * E4 cover sheet: 10 frames in the trim window, selected = border + check,
 * system frame clears the custom flag, selection never blocks Post.
 */

import { render, screen, userEvent } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import { CoverSheet } from "../cover-sheet";
import type { VideoDraftSource, VideoDraftTrim } from "../../types";

const SOURCE: VideoDraftSource = {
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
};

const TRIM: VideoDraftTrim = { startMs: 5_000, endMs: 15_000 };

jest.mock("expo-video", () => {
  const stable = { generateThumbnailsAsync: jest.fn(async () => []) };
  return { useVideoPlayer: () => stable };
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

jest.mock("@/shared/lib/haptics", () => ({
  hapticLight: jest.fn(),
}));

jest.mock("@/shared/ui", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const actual =
    jest.requireActual<typeof import("@/shared/ui")>("@/shared/ui");
  const { Pressable, View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    ...actual,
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
            { testID } as unknown as Record<string, unknown>,
            children,
          )
        : null,
    PressableScale: ({
      children,
      onPress,
      testID,
      ...rest
    }: {
      children: ReactNode;
      onPress?: () => void;
      testID?: string;
    }) =>
      React.createElement(
        Pressable,
        { onPress, testID, ...rest } as unknown as Record<string, unknown>,
        children,
      ),
  };
});

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

describe("CoverSheet", () => {
  it("renders 10 frames in the trim window", async () => {
    await render(
      <CoverSheet
        visible
        onClose={jest.fn()}
        source={SOURCE}
        trim={TRIM}
        coverTimeMs={0}
        coverCustom={false}
        onSelect={jest.fn()}
        onUseSystem={jest.fn()}
      />,
      { wrapper },
    );

    expect(screen.getByTestId("video-cover-sheet")).toBeTruthy();
    expect(screen.getByTestId("video-cover-grid")).toBeTruthy();
    for (let index = 0; index < 10; index += 1) {
      expect(screen.getByTestId(`video-cover-frame-${index}`)).toBeTruthy();
    }
  });

  it("marks the selected frame with border + check only when custom", async () => {
    // Trim 5000..15000, 10 frames -> frame 0 center = 5500ms, relative 500ms.
    await render(
      <CoverSheet
        visible
        onClose={jest.fn()}
        source={SOURCE}
        trim={TRIM}
        coverTimeMs={500}
        coverCustom
        onSelect={jest.fn()}
        onUseSystem={jest.fn()}
      />,
      { wrapper },
    );

    expect(
      screen.getByTestId("video-cover-frame-0-selected"),
    ).toBeTruthy();
  });

  it("shows no check when using the system frame", async () => {
    await render(
      <CoverSheet
        visible
        onClose={jest.fn()}
        source={SOURCE}
        trim={TRIM}
        coverTimeMs={500}
        coverCustom={false}
        onSelect={jest.fn()}
        onUseSystem={jest.fn()}
      />,
      { wrapper },
    );

    expect(
      screen.queryByTestId("video-cover-frame-0-selected"),
    ).toBeNull();
  });

  it("tapping a frame selects it and closes", async () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();
    await render(
      <CoverSheet
        visible
        onClose={onClose}
        source={SOURCE}
        trim={TRIM}
        coverTimeMs={0}
        coverCustom={false}
        onSelect={onSelect}
        onUseSystem={jest.fn()}
      />,
      { wrapper },
    );

    await userEvent.press(screen.getByTestId("video-cover-frame-3"));
    // Frame 3 center = 8500ms source -> 3500ms relative to trim start.
    expect(onSelect).toHaveBeenCalledWith(3500);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("use system clears custom and closes", async () => {
    const onUseSystem = jest.fn();
    const onClose = jest.fn();
    await render(
      <CoverSheet
        visible
        onClose={onClose}
        source={SOURCE}
        trim={TRIM}
        coverTimeMs={500}
        coverCustom
        onSelect={jest.fn()}
        onUseSystem={onUseSystem}
      />,
      { wrapper },
    );

    await userEvent.press(screen.getByTestId("video-cover-system"));
    expect(onUseSystem).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

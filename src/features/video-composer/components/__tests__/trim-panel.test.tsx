import { render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import { TrimPanel } from "../trim-panel";

jest.mock("expo-video", () => {
  const stable = { generateThumbnailsAsync: jest.fn(async () => []) };
  return { useVideoPlayer: () => stable };
});

jest.mock("../timeline", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Timeline: (props: Record<string, unknown>) =>
      React.createElement(View, { ...props, testID: "mock-timeline" }),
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

describe("TrimPanel", () => {
  it("renders the panel with timeline and close", async () => {
    await render(
      <TrimPanel
        source={{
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
        }}
        trim={{ startMs: 0, endMs: 10_000 }}
        playheadMs={0}
        onTrimChange={jest.fn()}
        onPlayheadChange={jest.fn()}
        onClose={jest.fn()}
      />,
      { wrapper },
    );
    expect(screen.getByTestId("video-editor-trim-panel")).toBeTruthy();
    expect(screen.getByTestId("video-editor-trim-close")).toBeTruthy();
  });
});

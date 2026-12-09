import { render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import { Timeline } from "../timeline";
import type { VideoDraftTrim } from "../../types";

jest.mock("expo-image", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Image: (props: Record<string, unknown>) =>
      React.createElement(View, props),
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

jest.mock("react-native-gesture-handler", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  const chain = () => {
    const api: Record<string, () => unknown> = {};
    (["hitSlop", "onBegin", "onUpdate", "onEnd", "onFinalize"] as const).forEach(
      (method) => {
        api[method] = () => api;
      },
    );
    return api;
  };
  return {
    Gesture: { Pan: chain },
    GestureDetector: ({ children }: { children: ReactNode }) =>
      React.createElement(View, null, children),
  };
});

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

const TRIM: VideoDraftTrim = { startMs: 5_000, endMs: 20_000 };

describe("Timeline (E2 Gesture)", () => {
  it("renders readout and gesture targets with new editor testIDs", async () => {
    await render(
      <Timeline
        durationMs={60_000}
        trim={TRIM}
        playheadMs={8_000}
        thumbnails={[]}
        onTrimChange={jest.fn()}
        onPlayheadChange={jest.fn()}
      />,
      { wrapper },
    );
    expect(screen.getByTestId("video-editor-timeline")).toBeTruthy();
    expect(screen.getByTestId("video-editor-timeline-readout")).toBeTruthy();
    expect(screen.getByTestId("video-editor-trim-window")).toBeTruthy();
    expect(screen.getByTestId("video-editor-trim-handle-start")).toBeTruthy();
    expect(screen.getByTestId("video-editor-trim-handle-end")).toBeTruthy();
    expect(screen.getByTestId("video-editor-playhead")).toBeTruthy();
  });

  it("adjusts the start handle via accessibility actions (100 ms steps)", async () => {
    const onTrimChange = jest.fn();
    await render(
      <Timeline
        durationMs={60_000}
        trim={TRIM}
        playheadMs={8_000}
        thumbnails={[]}
        onTrimChange={onTrimChange}
        onPlayheadChange={jest.fn()}
      />,
      { wrapper },
    );
    const handle = screen.getByTestId("video-editor-trim-handle-start");
    const { fireEvent } = jest.requireActual("@testing-library/react-native");
    fireEvent(handle, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    expect(onTrimChange).toHaveBeenCalledWith({ startMs: 5_100, endMs: 20_000 });
  });
});

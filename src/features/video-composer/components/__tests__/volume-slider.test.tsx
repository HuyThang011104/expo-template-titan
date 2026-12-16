/**
 * E5 volume slider: native `@expo/ui` slider for drags, `adjustable` role +
 * increment/decrement actions for TalkBack/VoiceOver, 10% snapping.
 */

import { render, screen, userEvent } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import { VolumeSlider } from "../volume-slider";

jest.mock("@expo/ui/community/slider", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { Pressable } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Slider: ({
      value,
      disabled,
      onValueChange,
    }: {
      value: number;
      disabled?: boolean;
      onValueChange?: (value: number) => void;
    }) =>
      React.createElement(Pressable, {
        testID: "mock-native-slider",
        accessibilityState: { disabled },
        onPress: () => onValueChange?.(Math.min(1, value + 0.05)),
      }),
  };
});

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

describe("VolumeSlider", () => {
  it("shows the percent and exposes an adjustable node", async () => {
    await render(
      <VolumeSlider
        value={0.5}
        onChange={jest.fn()}
        label="Original audio"
        testID="video-audio-original-volume"
      />,
      { wrapper },
    );

    expect(screen.getByText("50%")).toBeTruthy();
    const node = screen.getByTestId("video-audio-original-volume");
    expect(node.props.accessibilityRole).toBe("adjustable");
    expect(node.props.accessibilityValue).toMatchObject({
      min: 0,
      max: 100,
      now: 50,
    });
  });

  it("snaps native drags to 10% steps", async () => {
    const onChange = jest.fn();
    await render(
      <VolumeSlider
        value={0.5}
        onChange={onChange}
        label="Original audio"
        testID="video-audio-original-volume"
      />,
      { wrapper },
    );

    await userEvent.press(screen.getByTestId("mock-native-slider"));
    // 0.55 native -> snapped to 0.6.
    expect(onChange).toHaveBeenCalledWith(0.6);
  });

  it("adjusts by 10% through screen-reader actions", async () => {
    const onChange = jest.fn();
    await render(
      <VolumeSlider
        value={0.5}
        onChange={onChange}
        label="Original audio"
        testID="video-audio-original-volume"
      />,
      { wrapper },
    );

    const node = screen.getByTestId("video-audio-original-volume");
    node.props.onAccessibilityAction({ nativeEvent: { actionName: "increment" } });
    expect(onChange).toHaveBeenLastCalledWith(0.6);
    node.props.onAccessibilityAction({ nativeEvent: { actionName: "decrement" } });
    expect(onChange).toHaveBeenLastCalledWith(0.4);
  });
});

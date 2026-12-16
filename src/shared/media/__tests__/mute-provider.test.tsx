import { act, render, screen, fireEvent } from "@testing-library/react-native";
import React from "react";
import { Text } from "react-native";

import { MuteProvider, useMuted } from "../mute-provider";

function Probe({ testID }: { testID: string }) {
  const { muted } = useMuted();
  return <Text testID={testID}>{muted ? "muted" : "unmuted"}</Text>;
}

function ToggleButton() {
  const { toggle } = useMuted();
  return <Text testID="toggle" onPress={toggle} />;
}

describe("MuteProvider (VF0)", () => {
  it("defaults to muted (autoplay policy)", async () => {
    await act(async () => {
      render(
        <MuteProvider>
          <Probe testID="p1" />
        </MuteProvider>,
      );
    });
    expect(screen.getByTestId("p1").props.children).toBe("muted");
  });

  it("toggle flips every consumer (global store)", async () => {
    await act(async () => {
      render(
        <MuteProvider>
          <Probe testID="p1" />
          <Probe testID="p2" />
          <ToggleButton />
        </MuteProvider>,
      );
    });
    await act(async () => {
      fireEvent(screen.getByTestId("toggle"), "press");
    });
    expect(screen.getByTestId("p1").props.children).toBe("unmuted");
    expect(screen.getByTestId("p2").props.children).toBe("unmuted");
  });
});

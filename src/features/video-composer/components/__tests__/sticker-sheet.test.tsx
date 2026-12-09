/**
 * E5 sticker sheet: pack tabs use dual selected cues (primary fill + check),
 * tapping a sticker selects and closes.
 */

import { render, screen, userEvent } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import { StickerSheet } from "../sticker-sheet";

jest.mock("../../lib/overlay-assets", () => ({
  OVERLAY_STICKER_PACKS: ["shapes", "faces"],
  OVERLAY_STICKER_ASSETS: [
    { id: "s1", pack: "shapes", name: "Circle", base64: "AAA" },
    { id: "s2", pack: "shapes", name: "Square", base64: "AAA" },
    { id: "f1", pack: "faces", name: "Smile", base64: "AAA" },
  ],
}));

jest.mock("expo-image", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Image: (props: Record<string, unknown>) =>
      React.createElement(View, props),
  };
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

jest.mock("@/shared/ui", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const actual =
    jest.requireActual<typeof import("@/shared/ui")>("@/shared/ui");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    ...actual,
    Icon: ({ name }: { name: string }) =>
      React.createElement(View, { testID: `mock-icon-${name}` }),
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
  };
});

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

describe("StickerSheet", () => {
  it("marks the selected pack with color and check", async () => {
    await render(
      <StickerSheet
        visible
        onClose={jest.fn()}
        onSelect={jest.fn()}
      />,
      { wrapper },
    );

    expect(screen.getByTestId("video-sticker-sheet")).toBeTruthy();
    // Default pack is "shapes": exactly one check badge.
    expect(screen.getAllByTestId("mock-icon-check")).toHaveLength(1);
    expect(
      screen.getByTestId("video-sticker-pack-shapes").props.accessibilityState,
    ).toMatchObject({ selected: true });
  });

  it("selects a sticker and closes", async () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();
    await render(
      <StickerSheet visible onClose={onClose} onSelect={onSelect} />,
      { wrapper },
    );

    await userEvent.press(screen.getByTestId("video-sticker-s1"));
    expect(onSelect).toHaveBeenCalledWith("s1");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("switches packs and moves the check", async () => {
    await render(
      <StickerSheet
        visible
        onClose={jest.fn()}
        onSelect={jest.fn()}
      />,
      { wrapper },
    );

    await userEvent.press(screen.getByTestId("video-sticker-pack-faces"));
    expect(screen.getByTestId("video-sticker-f1")).toBeTruthy();
    expect(screen.queryByTestId("video-sticker-s1")).toBeNull();
    expect(
      screen.getByTestId("video-sticker-pack-faces").props.accessibilityState,
    ).toMatchObject({ selected: true });
  });
});

/**
 * VC1.2 Create menu sheet: enabled rows navigate through callbacks, and an
 * unavailable video engine disables Video/Drafts while Photo or text stays
 * usable.
 */

import {
  fireEvent,
  render,
  screen,
  userEvent,
} from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { CreateMenuSheet } from "../create-menu-sheet";

jest.mock("expo-symbols", () => {
  const { View } = jest.requireActual("react-native");
  return {
    SymbolView: (props: Record<string, unknown>) => (
      <View testID="symbol-view" {...props} />
    ),
  };
});

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

const callbacks = {
  onVideo: jest.fn(),
  onPost: jest.fn(),
  onDrafts: jest.fn(),
};

describe("CreateMenuSheet", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders the three rows and fires their callbacks", async () => {
    await render(
      <CreateMenuSheet videoEnabled draftsEnabled {...callbacks} />,
      { wrapper },
    );

    expect(screen.getByText("Video")).toBeTruthy();
    expect(screen.getByText("Photo or text")).toBeTruthy();
    expect(screen.getByText("Drafts")).toBeTruthy();

    const user = userEvent.setup();
    await user.press(screen.getByTestId("create-menu-video"));
    await user.press(screen.getByTestId("create-menu-post"));
    await user.press(screen.getByTestId("create-menu-drafts"));

    expect(callbacks.onVideo).toHaveBeenCalledTimes(1);
    expect(callbacks.onPost).toHaveBeenCalledTimes(1);
    expect(callbacks.onDrafts).toHaveBeenCalledTimes(1);
  });

  it("disables Video and Drafts when the engine is unavailable", async () => {
    await render(
      <CreateMenuSheet videoEnabled={false} draftsEnabled={false} {...callbacks} />,
      { wrapper },
    );

    expect(
      screen.getAllByText("Update the app to use video"),
    ).toHaveLength(2);
    expect(screen.getByTestId("create-menu-video")).toBeDisabled();
    expect(screen.getByTestId("create-menu-drafts")).toBeDisabled();

    fireEvent.press(screen.getByTestId("create-menu-video"));
    fireEvent.press(screen.getByTestId("create-menu-drafts"));
    fireEvent.press(screen.getByTestId("create-menu-post"));

    expect(callbacks.onVideo).not.toHaveBeenCalled();
    expect(callbacks.onDrafts).not.toHaveBeenCalled();
    expect(callbacks.onPost).toHaveBeenCalledTimes(1);
  });

  it("keeps Photo or text enabled on web-like unavailable states", async () => {
    await render(
      <CreateMenuSheet videoEnabled={false} draftsEnabled={false} {...callbacks} />,
      { wrapper },
    );

    expect(screen.getByTestId("create-menu-post")).toBeEnabled();
    expect(screen.queryByText("Record or choose a vertical video")).toBeNull();
    expect(screen.queryByText("Continue a video draft")).toBeNull();
  });
});

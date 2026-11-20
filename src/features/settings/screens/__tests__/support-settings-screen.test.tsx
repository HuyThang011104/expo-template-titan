import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { openBrowserAsync } from "expo-web-browser";
import { Linking } from "react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { SupportSettingsScreen } from "../support-settings-screen";

let mockNetInfoState = { isConnected: true, isInternetReachable: true };

jest.mock("@react-native-community/netinfo", () => ({
  useNetInfo: () => mockNetInfoState,
}));

jest.mock("expo-web-browser", () => ({
  openBrowserAsync: jest.fn(async () => ({ type: "dismiss" })),
}));

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { version: "1.0.0" } },
}));

jest.mock("expo-symbols", () => {
  const { View } = jest.requireActual("react-native");
  return {
    SymbolView: (props: Record<string, unknown>) => <View testID="symbol-view" {...props} />,
  };
});

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
}));

jest.setTimeout(30000);

const openBrowser = openBrowserAsync as jest.Mock;

describe("SupportSettingsScreen (S7)", () => {
  beforeEach(() => {
    mockNetInfoState = { isConnected: true, isInternetReachable: true };
    openBrowser.mockClear();
    openBrowser.mockResolvedValue({ type: "dismiss" });
  });

  it("opens docs in-app, shows the app.config version, and falls back inline offline", async () => {
    const openURLSpy = jest
      .spyOn(Linking, "openURL")
      .mockImplementation((() => Promise.resolve()) as () => Promise<void>);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemeProvider initialName="light">{children}</ThemeProvider>
    );

    // NOTE (S1 env rule): single render per file; offline coverage uses
    // rerender, never a second mount.
    const { rerender } = await render(<SupportSettingsScreen />, { wrapper });
    await waitFor(() => {
      expect(screen.getByTestId("support-help-center")).toBeTruthy();
      expect(screen.getByTestId("support-terms")).toBeTruthy();
      expect(screen.getByTestId("support-rate")).toBeTruthy();
    });

    // S7: version matches `app.config.ts`.
    expect(screen.getByText("1.0.0")).toBeTruthy();

    // Online: help center opens in the in-app browser, no inline fallback.
    await act(async () => {
      fireEvent.press(screen.getByTestId("support-help-center"));
    });
    await waitFor(() => {
      expect(openBrowser).toHaveBeenCalledWith("https://titan.example/help");
    });
    expect(screen.queryByTestId("support-fallback-help-center")).toBeNull();

    // Rate + contact go through Linking.
    await act(async () => {
      fireEvent.press(screen.getByTestId("support-rate"));
    });
    await waitFor(() => {
      expect(openURLSpy).toHaveBeenCalledWith(expect.stringContaining("titan"));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("support-contact"));
    });
    await waitFor(() => {
      expect(openURLSpy).toHaveBeenCalledWith("mailto:support@titan.example");
    });

    // Offline: legal rows fall back inline instead of leaving the app.
    mockNetInfoState = { isConnected: false, isInternetReachable: false };
    await rerender(<SupportSettingsScreen />);
    const browserCalls = openBrowser.mock.calls.length;
    await act(async () => {
      fireEvent.press(screen.getByTestId("support-terms"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("support-fallback-terms")).toBeTruthy();
    });
    expect(openBrowser.mock.calls.length).toBe(browserCalls);
    expect(screen.queryByTestId("support-open-error")).toBeNull();

    // Online but the browser throws: inline fallback + inline error, no crash.
    mockNetInfoState = { isConnected: true, isInternetReachable: true };
    openBrowser.mockRejectedValueOnce(new Error("no browser"));
    await rerender(<SupportSettingsScreen />);
    await act(async () => {
      fireEvent.press(screen.getByTestId("support-privacy"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("support-fallback-privacy")).toBeTruthy();
      expect(screen.getByTestId("support-open-error")).toBeTruthy();
    });

    openURLSpy.mockRestore();
  });
});

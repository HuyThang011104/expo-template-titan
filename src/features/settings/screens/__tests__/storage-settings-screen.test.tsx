import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { createMockFetch } from "../../../../shared/api/mock-handlers";
import { createQueryClient } from "../../../../shared/query/query-client";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { StorageSettingsScreen } from "../storage-settings-screen";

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

describe("StorageSettingsScreen (S6)", () => {
  it("usage in MB, playback toggles, clear cache to zero, export keeps behavior", async () => {
    const qc = createQueryClient();
    (globalThis as { fetch?: unknown }).fetch = createMockFetch({
      delayMs: 0,
    }) as unknown as typeof fetch;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <ThemeProvider initialName="light">{children}</ThemeProvider>
      </QueryClientProvider>
    );

    // NOTE (S1 env rule): single render per file; state commits through act()
    // before the assertions.
    await render(<StorageSettingsScreen />, { wrapper });
    await waitFor(() => {
      expect(screen.getByTestId("storage-autoplay")).toBeTruthy();
      expect(screen.getByTestId("storage-usage-cache")).toBeTruthy();
      expect(screen.getByTestId("account-export-button")).toBeTruthy();
    });

    // S6: usage shows mock MB.
    expect(screen.getByText("128.4 MB")).toBeTruthy();

    // Autoplay option persists through the mock.
    await act(async () => {
      fireEvent.press(screen.getByTestId("storage-autoplay-option-never"));
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("storage-autoplay-option-never").props.accessibilityState,
      ).toMatchObject({ selected: true });
    });

    // Data saver toggle persists.
    await act(async () => {
      fireEvent(screen.getByTestId("storage-data-saver-switch"), "onValueChange", true);
    });
    await waitFor(() => {
      expect(screen.getByTestId("storage-data-saver-switch").props.value).toBe(true);
    });

    // Clear cache zeroes the usage.
    await act(async () => {
      fireEvent.press(screen.getByTestId("storage-clear-cache-button"));
    });
    await waitFor(() => {
      expect(screen.getByText("0 B")).toBeTruthy();
    });

    // Export keeps its old behavior from the new home.
    await act(async () => {
      fireEvent.press(screen.getByTestId("account-export-button"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("account-export-summary")).toBeTruthy();
    });
  });
});

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { createMockFetch } from "../../../../shared/api/mock-handlers";
import { createQueryClient } from "../../../../shared/query/query-client";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { NotifSettingsScreen } from "../notif-settings-screen";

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

describe("NotifSettingsScreen (S4)", () => {
  it("master gate, activity rows, quiet hours, preview", async () => {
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
    await render(<NotifSettingsScreen />, { wrapper });
    await waitFor(() => {
      expect(screen.getByTestId("notif-pref-push-master")).toBeTruthy();
      expect(screen.getByTestId("notif-pref-preview-in-app")).toBeTruthy();
    });

    // S4: 11 rows total (master + 8 activity + quiet + preview).
    expect(screen.getByTestId("notif-pref-like")).toBeTruthy();
    expect(screen.getByTestId("notif-pref-follow")).toBeTruthy();
    expect(screen.getByTestId("notif-pref-comment")).toBeTruthy();
    expect(screen.getByTestId("notif-pref-mention")).toBeTruthy();
    expect(screen.getByTestId("notif-pref-message")).toBeTruthy();
    expect(screen.getByTestId("notif-pref-follow-request")).toBeTruthy();
    expect(screen.getByTestId("notif-pref-reels")).toBeTruthy();
    expect(screen.getByTestId("notif-pref-live")).toBeTruthy();
    expect(screen.getByTestId("notif-pref-quiet-hours")).toBeTruthy();

    // Push master off disables granular rows but keeps their values.
    await act(async () => {
      fireEvent(screen.getByTestId("notif-pref-push-master-switch"), "onValueChange", false);
    });
    await waitFor(() => {
      expect(screen.getByTestId("notif-pref-like-switch").props.disabled).toBe(true);
      expect(screen.getByTestId("notif-pref-preview-in-app-switch").props.disabled).toBe(true);
    });
    expect(screen.getByTestId("notif-pref-like-switch").props.value).toBe(true);

    await act(async () => {
      fireEvent(screen.getByTestId("notif-pref-push-master-switch"), "onValueChange", true);
    });
    await waitFor(() => {
      expect(screen.getByTestId("notif-pref-like-switch").props.disabled).toBe(false);
    });

    // New kind toggle persists through the mock.
    await act(async () => {
      fireEvent(screen.getByTestId("notif-pref-follow-request-switch"), "onValueChange", false);
    });
    await waitFor(() => {
      expect(screen.getByTestId("notif-pref-follow-request-switch").props.value).toBe(false);
    });

    // Quiet mode reveals the preset schedule; select an early window.
    await act(async () => {
      fireEvent(screen.getByTestId("notif-pref-quiet-hours-switch"), "onValueChange", true);
    });
    await waitFor(() => {
      expect(screen.getByTestId("notif-settings-quiet-schedule")).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("notif-settings-quiet-schedule-option-early"));
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("notif-settings-quiet-schedule-option-early").props.accessibilityState,
      ).toMatchObject({ selected: true });
    });

    // In-app preview off.
    await act(async () => {
      fireEvent(screen.getByTestId("notif-pref-preview-in-app-switch"), "onValueChange", false);
    });
    await waitFor(() => {
      expect(screen.getByTestId("notif-pref-preview-in-app-switch").props.value).toBe(false);
    });
  });
});

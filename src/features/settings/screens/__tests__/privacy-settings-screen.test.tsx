import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { router } from "expo-router";
import type { ReactNode } from "react";

import { createMockFetch } from "../../../../shared/api/mock-handlers";
import { createQueryClient } from "../../../../shared/query/query-client";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { PrivacySettingsScreen } from "../privacy-settings-screen";

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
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

const push = router.push as jest.Mock;

describe("PrivacySettingsScreen (S3)", () => {
  it("privacy flow: private toggle, story + sensitive saves, then safety nav", async () => {
    const qc = createQueryClient();
    (globalThis as { fetch?: unknown }).fetch = createMockFetch({
      delayMs: 0,
    }) as unknown as typeof fetch;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <ThemeProvider initialName="light">{children}</ThemeProvider>
      </QueryClientProvider>
    );

    // NOTE (S1 env rule): single render per file; state commits before
    // the haptic nav-row presses at the end.
    await render(<PrivacySettingsScreen />, { wrapper });
    await waitFor(() => {
      expect(screen.getByTestId("privacy-private-account")).toBeTruthy();
      expect(screen.getByTestId("privacy-row-blocked")).toBeTruthy();
    });

    // Private account toggle on (mock PATCH flips `isPrivate`).
    await act(async () => {
      fireEvent(screen.getByTestId("privacy-private-account-switch"), "onValueChange", true);
    });
    await waitFor(() => {
      expect(screen.getByTestId("privacy-private-account-switch").props.value).toBe(true);
    });
    // Toggle back off so the shared mock keeps defaults for other tests.
    await act(async () => {
      fireEvent(screen.getByTestId("privacy-private-account-switch"), "onValueChange", false);
    });
    await waitFor(() => {
      expect(screen.getByTestId("privacy-private-account-switch").props.value).toBe(false);
    });

    // Story audience + sensitive filter saves (mock PATCH partial).
    await act(async () => {
      fireEvent.press(screen.getByTestId("privacy-story-option-close_friends"));
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("privacy-story-option-close_friends").props.accessibilityState,
      ).toMatchObject({ selected: true });
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("privacy-story-option-everyone"));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("privacy-sensitive-option-hide"));
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("privacy-sensitive-option-hide").props.accessibilityState,
      ).toMatchObject({ selected: true });
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("privacy-sensitive-option-allow"));
    });

    // Safety nav rows last (haptic presses).
    fireEvent.press(screen.getByTestId("privacy-row-blocked"));
    expect(push).toHaveBeenCalledWith({ pathname: "/settings/privacy/blocked" });
    fireEvent.press(screen.getByTestId("privacy-row-follow-requests"));
    expect(push).toHaveBeenCalledWith({ pathname: "/follow-requests" });
  });
});

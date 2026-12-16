import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { router } from "expo-router";
import { Alert } from "react-native";
import type { ReactNode } from "react";

import { useMe } from "../../../../entities/user";
import { createMockFetch } from "../../../../shared/api/mock-handlers";
import {
  SessionContext,
  type SessionContextValue,
} from "../../../../shared/auth/session-provider";
import { LocaleProvider } from "../../../../shared/i18n/locale-provider";
import { createQueryClient } from "../../../../shared/query/query-client";
import { ThemePreferenceProvider } from "../../../../shared/ui/theme/theme-preference";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { AccountOverviewScreen } from "../account-overview-screen";

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
}));

jest.mock("../../../../entities/user", () => ({
  useMe: jest.fn(),
}));

const mockUseMe = useMe as jest.Mock;

jest.mock("expo-symbols", () => {
  const { View } = jest.requireActual("react-native");
  return {
    SymbolView: (props: Record<string, unknown>) => <View testID="symbol-view" {...props} />,
  };
});

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
}));

jest.mock("expo-image", () => {
  const { View } = jest.requireActual("react-native");
  return {
    Image: (props: Record<string, unknown>) => <View testID="avatar-image" {...props} />,
  };
});

jest.setTimeout(30000);

const push = router.push as jest.Mock;

describe("AccountOverviewScreen (S2)", () => {
  it("overview flow: danger zone, then nav rows", async () => {
    const qc = createQueryClient();
    (globalThis as { fetch?: unknown }).fetch = createMockFetch({
      delayMs: 0,
    }) as unknown as typeof fetch;
    const signOut = jest.fn();
    mockUseMe.mockReturnValue({
      data: { id: "u-1", handle: "ava", displayName: "Ava", avatarUrl: null },
    });
    const session: SessionContextValue = {
      session: "dev-token",
      isLoading: false,
      signIn: () => {},
      signOut,
    };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <ThemeProvider initialName="light">
          <ThemePreferenceProvider>
            <LocaleProvider>
              <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
            </LocaleProvider>
          </ThemePreferenceProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    // NOTE (S1 env rule): single render per file; state commits before the
    // haptic nav-row presses at the end.
    await render(<AccountOverviewScreen />, { wrapper });
    await waitFor(() => {
      expect(screen.getByTestId("account-nav-security")).toBeTruthy();
    });
    expect(screen.queryByTestId("account-export-button")).toBeNull();
    // S6: export lives on the Storage screen now.
    // S5: theme + language moved to the Appearance screen.
    expect(screen.queryByTestId("account-language-section")).toBeNull();
    expect(screen.queryByTestId("account-theme-section")).toBeNull();
    expect(screen.getByTestId("account-delete-button")).toBeTruthy();

    // Delete: two inline steps, handle typing, native Alert as final gate.
    await act(async () => {
      fireEvent.press(screen.getByTestId("account-delete-button"));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("account-delete-continue-button"));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByTestId("account-delete-confirm-input"), "ava");
    });
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await act(async () => {
      fireEvent.press(screen.getByTestId("account-delete-confirm-button"));
    });
    expect(alertSpy).toHaveBeenCalledWith(
      "Delete account?",
      expect.any(String),
      expect.arrayContaining([expect.objectContaining({ text: "Delete" })]),
    );
    const deleteButtons = alertSpy.mock.calls[0][2] as {
      text: string;
      onPress?: () => void;
    }[];
    await act(async () => {
      deleteButtons.find((button) => button.text === "Delete")?.onPress?.();
    });
    await waitFor(() => {
      expect(signOut).toHaveBeenCalledTimes(1);
    });
    alertSpy.mockRestore();

    // Deactivate: single button + native Alert confirm.
    const deactivateSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await act(async () => {
      fireEvent.press(screen.getByTestId("account-deactivate-button"));
    });
    expect(deactivateSpy).toHaveBeenCalledWith(
      "Deactivate account?",
      expect.any(String),
      expect.arrayContaining([expect.objectContaining({ text: "Deactivate" })]),
    );
    const deactivateButtons = deactivateSpy.mock.calls[0][2] as {
      text: string;
      onPress?: () => void;
    }[];
    await act(async () => {
      deactivateButtons.find((button) => button.text === "Deactivate")?.onPress?.();
    });
    await waitFor(() => {
      expect(signOut).toHaveBeenCalledTimes(2);
    });
    deactivateSpy.mockRestore();

    // Nav rows last (haptic presses).
    fireEvent.press(screen.getByTestId("account-nav-personal-info"));
    expect(push).toHaveBeenCalledWith({ pathname: "/settings/account/personal-info" });
    fireEvent.press(screen.getByTestId("account-nav-security"));
    expect(push).toHaveBeenCalledWith({ pathname: "/settings/account/security" });
    fireEvent.press(screen.getByTestId("account-nav-sessions"));
    expect(push).toHaveBeenCalledWith({ pathname: "/settings/account/sessions" });
  });
});

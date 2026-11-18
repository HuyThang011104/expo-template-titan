import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { Alert } from "react-native";
import type { ReactNode } from "react";

import { createMockFetch } from "../../../../shared/api/mock-handlers";
import {
  SessionContext,
  type SessionContextValue,
} from "../../../../shared/auth/session-provider";
import { createQueryClient } from "../../../../shared/query/query-client";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { AccountSecurityScreen } from "../account-security-screen";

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

describe("AccountSecurityScreen (S2)", () => {
  it("security flow: password, 2FA cycle, login alerts", async () => {
    const qc = createQueryClient();
    (globalThis as { fetch?: unknown }).fetch = createMockFetch({
      delayMs: 0,
    }) as unknown as typeof fetch;
    const session: SessionContextValue = {
      session: "dev-token",
      isLoading: false,
      signIn: () => {},
      signOut: () => {},
    };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <ThemeProvider initialName="light">
          <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    // NOTE (S1 env rule): single render per file.
    await render(<AccountSecurityScreen />, { wrapper });
    await waitFor(() => {
      expect(screen.getByTestId("account-password-save-button")).toBeTruthy();
      expect(screen.getByTestId("security-2fa-enable-button")).toBeTruthy();
    });

    // Password change (mock accepts current "old123" + 6+ char new).
    await act(async () => {
      fireEvent.changeText(screen.getByTestId("account-current-password-input"), "old123");
    });
    await act(async () => {
      fireEvent.changeText(screen.getByTestId("account-new-password-input"), "brand-new-1");
    });
    await act(async () => {
      fireEvent.changeText(screen.getByTestId("account-confirm-password-input"), "brand-new-1");
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("account-password-save-button"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("account-password-success")).toBeTruthy();
    });

    // 2FA: enable → setup shows secret → wrong code errors → right code on.
    await act(async () => {
      fireEvent.press(screen.getByTestId("security-2fa-enable-button"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("security-2fa-secret")).toBeTruthy();
    });
    await act(async () => {
      fireEvent.changeText(screen.getByTestId("security-2fa-code-input"), "000000");
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("security-2fa-confirm-button"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("security-2fa-error")).toBeTruthy();
    });
    await act(async () => {
      fireEvent.changeText(screen.getByTestId("security-2fa-code-input"), "123456");
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("security-2fa-confirm-button"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("security-2fa-disable-button")).toBeTruthy();
    });

    // 2FA: disable via native Alert.
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    fireEvent.press(screen.getByTestId("security-2fa-disable-button"));
    expect(alertSpy).toHaveBeenCalledWith(
      "Turn off two-step verification?",
      expect.any(String),
      expect.arrayContaining([expect.objectContaining({ text: "Turn off" })]),
    );
    const buttons = alertSpy.mock.calls[0][2] as {
      text: string;
      onPress?: () => void;
    }[];
    await act(async () => {
      buttons.find((button) => button.text === "Turn off")?.onPress?.();
    });
    await waitFor(() => {
      expect(screen.getByTestId("security-2fa-enable-button")).toBeTruthy();
    });
    alertSpy.mockRestore();

    // Login alerts toggle last (haptic row).
    await act(async () => {
      fireEvent(screen.getByTestId("security-login-alerts-switch"), "onValueChange", false);
    });
    await waitFor(() => {
      expect(screen.getByTestId("security-login-alerts-switch").props.value).toBe(false);
    });
  });
});

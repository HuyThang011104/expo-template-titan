import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { createMockFetch } from "../../../../shared/api/mock-handlers";
import {
  SessionContext,
  type SessionContextValue,
} from "../../../../shared/auth/session-provider";
import { createQueryClient } from "../../../../shared/query/query-client";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { AccountSessionsScreen } from "../account-sessions-screen";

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

describe("AccountSessionsScreen (S2)", () => {
  it("lists sessions and revokes a remote one", async () => {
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
    await render(<AccountSessionsScreen />, { wrapper });
    await waitFor(() => {
      expect(screen.getByTestId("account-session-sess-web")).toBeTruthy();
      expect(screen.getByTestId("account-session-sess-current")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId("account-session-revoke-sess-web"));
    });
    await waitFor(() => {
      expect(screen.queryByTestId("account-session-sess-web")).toBeNull();
    });
    // Current device row stays.
    expect(screen.getByTestId("account-session-sess-current")).toBeTruthy();
  });
});

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { blockUserRemote, muteUserRemote } from "../../../../entities/user";
import { createMockFetch } from "../../../../shared/api/mock-handlers";
import { createQueryClient } from "../../../../shared/query/query-client";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { PrivacyBlockedScreen } from "../privacy-blocked-screen";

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

jest.mock("expo-image", () => {
  const { View } = jest.requireActual("react-native");
  return {
    Image: (props: Record<string, unknown>) => <View testID="avatar-image" {...props} />,
  };
});

jest.setTimeout(30000);

describe("PrivacyBlockedScreen (S3)", () => {
  it("blocked flow: lists seeded block + mute, unblocks, unmutes, then empties", async () => {
    const impl = createMockFetch({ delayMs: 0 });
    (globalThis as { fetch?: unknown }).fetch = impl as unknown as typeof fetch;
    // Seed one blocked + one muted account (mock state is per test file).
    await blockUserRemote("u-feed-4", { fetchImpl: impl });
    await muteUserRemote("u-feed-3", { fetchImpl: impl });

    const qc = createQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <ThemeProvider initialName="light">{children}</ThemeProvider>
      </QueryClientProvider>
    );

    // NOTE (S1 env rule): single render per file.
    await render(<PrivacyBlockedScreen />, { wrapper });
    await waitFor(() => {
      expect(screen.getByTestId("privacy-blocked-row-u-feed-4")).toBeTruthy();
      expect(screen.getByTestId("privacy-muted-row-u-feed-3")).toBeTruthy();
    });

    // Unblock: canonical relationship flips, list refreshes, row vanishes.
    await act(async () => {
      fireEvent.press(screen.getByTestId("privacy-blocked-unblock-u-feed-4"));
    });
    await waitFor(() => {
      expect(screen.queryByTestId("privacy-blocked-row-u-feed-4")).toBeNull();
    });
    expect(screen.getByTestId("privacy-blocked-none")).toBeTruthy();

    // Unmute: same discipline, then both lists are empty.
    await act(async () => {
      fireEvent.press(screen.getByTestId("privacy-muted-unmute-u-feed-3"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("privacy-blocked-empty")).toBeTruthy();
    });
  });
});

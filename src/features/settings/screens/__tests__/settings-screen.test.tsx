import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Alert } from "react-native";
import type { ReactNode } from "react";

import { useMe } from "../../../../entities/user";
import {
  SessionContext,
  type SessionContextValue,
} from "../../../../shared/auth/session-provider";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { SettingsScreen } from "../settings-screen";

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
}));

// Sync `me` mock: the hub's S1 surface (search/filter/logout/nav) must not
// depend on query timing.
jest.mock("../../../../entities/user/queries", () => ({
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

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { version: "9.9.9" } },
}));

jest.mock("../../../../shared/storage/secure", () => ({
  getSecureItem: jest.fn(async () => null),
  setSecureItem: jest.fn(async () => {}),
  deleteSecureItem: jest.fn(async () => {}),
}));

jest.mock("expo-splash-screen", () => ({
  hideAsync: jest.fn(async () => {}),
  preventAutoHideAsync: jest.fn(async () => {}),
}));

// Full-screen render; allow headroom over the 5s default.
jest.setTimeout(30000);

const push = router.push as jest.Mock;

const ME = {
  id: "u-1",
  handle: "ava",
  displayName: "Ava",
  avatarUrl: null,
};

describe("SettingsScreen hub (S1)", () => {
  it("hub flow: browse, search, log out", async () => {
    const signOut = jest.fn();
    mockUseMe.mockReturnValue({ data: ME });
    const session: SessionContextValue = {
      session: "dev-token",
      isLoading: false,
      signIn: () => {},
      signOut,
    };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemeProvider initialName="light">
        <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
      </ThemeProvider>
    );

    // NOTE: a single render per file — repeated full-screen mounts in one
    // file corrupt React 19 act scopes in this env (3rd+ mount never
    // commits), so the whole hub journey lives in this one flow test.
    await render(<SettingsScreen />, { wrapper });
    // React 19 state flushes async in this env — settle through waitFor.
    await waitFor(() => {
      expect(screen.getByTestId("settings-row-notifications")).toBeTruthy();
      expect(screen.getByTestId("settings-profile-card")).toBeTruthy();
    });

    // Legacy rows + footer version.
    expect(screen.getByTestId("settings-row-privacy")).toBeTruthy();
    expect(screen.getByTestId("settings-row-account")).toBeTruthy();
    expect(screen.getByTestId("settings-footer-version")).toBeTruthy();

    // Search filters across groups. Events that commit state go through
    // async act so React 19 flushes before the sync assertion — sequential
    // waitFor polls leak act scopes in this env, and row presses before
    // keystrokes starve later commits, so search runs before navigation.
    await act(async () => {
      fireEvent.changeText(screen.getByTestId("settings-search-input"), "theme");
    });
    expect(screen.getByTestId("settings-row-appearance")).toBeTruthy();
    expect(screen.queryByTestId("settings-row-account")).toBeNull();

    await act(async () => {
      fireEvent.changeText(screen.getByTestId("settings-search-input"), "zzz-no-such-setting");
    });
    expect(screen.getByTestId("settings-search-empty")).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByTestId("settings-search-clear"));
    });
    expect(screen.getByTestId("settings-row-account")).toBeTruthy();

    // Navigation: notifications + edit-profile via profile card.
    fireEvent.press(screen.getByTestId("settings-row-notifications"));
    expect(push).toHaveBeenCalledWith({ pathname: "/settings/notifications" });
    fireEvent.press(screen.getByTestId("settings-profile-card-button"));
    expect(push).toHaveBeenCalledWith({ pathname: "/edit-profile" });

    // Log out confirms via native alert before signing out.
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    fireEvent.press(screen.getByTestId("settings-row-logout"));
    expect(alertSpy).toHaveBeenCalledWith(
      "Log out?",
      expect.any(String),
      expect.arrayContaining([expect.objectContaining({ text: "Cancel" })]),
    );
    const buttons = alertSpy.mock.calls[0][2] as {
      text: string;
      onPress?: () => void;
    }[];
    buttons.find((button) => button.text === "Log out")?.onPress?.();
    expect(signOut).toHaveBeenCalledTimes(1);
    alertSpy.mockRestore();
  });
});

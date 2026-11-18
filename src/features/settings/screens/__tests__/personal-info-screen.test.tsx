import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import type { ReactNode } from "react";

import { useMe } from "../../../../entities/user";
import {
  SessionContext,
  type SessionContextValue,
} from "../../../../shared/auth/session-provider";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { PersonalInfoScreen } from "../personal-info-screen";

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

describe("PersonalInfoScreen (S2)", () => {
  it("shows identity, edits contact, links to edit-profile", async () => {
    mockUseMe.mockReturnValue({
      data: { id: "u-1", handle: "ava", displayName: "Ava", avatarUrl: null },
    });
    const session: SessionContextValue = {
      session: "dev-token",
      isLoading: false,
      signIn: () => {},
      signOut: () => {},
    };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemeProvider initialName="light">
        <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
      </ThemeProvider>
    );

    // NOTE (S1 env rule): single render per file.
    await render(<PersonalInfoScreen />, { wrapper });
    await waitFor(() => {
      expect(screen.getByTestId("personal-info-identity")).toBeTruthy();
    });
    expect(screen.getByTestId("personal-info-email-input").props.value).toBe("ava@example.com");

    await act(async () => {
      fireEvent.changeText(screen.getByTestId("personal-info-email-input"), "new@example.com");
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("personal-info-save-button"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("personal-info-saved")).toBeTruthy();
    });

    fireEvent.press(screen.getByTestId("personal-info-edit-profile-row"));
    expect(push).toHaveBeenCalledWith({ pathname: "/edit-profile" });
  });
});

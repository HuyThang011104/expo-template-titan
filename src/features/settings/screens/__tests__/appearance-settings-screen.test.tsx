import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { StyleSheet } from "react-native";

import { LocaleProvider, useLocale } from "../../../../shared/i18n/locale-provider";
import { getKvItem } from "../../../../shared/storage/kv";
import {
  Text,
  useAppearancePreferences,
  useThemeName,
} from "../../../../shared/ui";
import { AppearancePreferencesProvider } from "../../../../shared/ui/appearance/appearance-preference";
import { ThemePreferenceProvider } from "../../../../shared/ui/theme/theme-preference";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { AppearanceSettingsScreen } from "../appearance-settings-screen";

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

function Probe() {
  const themeName = useThemeName();
  const { locale } = useLocale();
  const { fontSize, boldText, reduceMotion } = useAppearancePreferences();
  return (
    <>
      <Text testID="probe-theme-name">{themeName}</Text>
      <Text testID="probe-locale">{locale}</Text>
      <Text testID="probe-body">body</Text>
      <Text testID="probe-prefs">{`${fontSize}/${String(boldText)}/${String(reduceMotion)}`}</Text>
    </>
  );
}

describe("AppearanceSettingsScreen (S5)", () => {
  it("theme/language reflect app-wide; text and motion persist locally", async () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemePreferenceProvider>
        <LocaleProvider>
          <AppearancePreferencesProvider>
            <ThemeProvider>{children}</ThemeProvider>
          </AppearancePreferencesProvider>
        </LocaleProvider>
      </ThemePreferenceProvider>
    );

    // NOTE (S1 env rule): single render per file; state commits through act().
    await render(
      <>
        <AppearanceSettingsScreen />
        <Probe />
      </>,
      { wrapper },
    );

    await waitFor(() => {
      expect(screen.getByTestId("appearance-theme")).toBeTruthy();
      expect(screen.getByTestId("appearance-language")).toBeTruthy();
      expect(screen.getByTestId("appearance-font-size")).toBeTruthy();
      expect(screen.getByTestId("appearance-bold-text")).toBeTruthy();
      expect(screen.getByTestId("appearance-reduce-motion")).toBeTruthy();
    });

    // Theme: picking dark changes the live app theme (no restart).
    await act(async () => {
      fireEvent.press(screen.getByTestId("appearance-theme-option-dark"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("probe-theme-name").props.children).toBe("dark");
    });
    expect(
      screen.getByTestId("appearance-theme-option-dark").props.accessibilityState,
    ).toMatchObject({ selected: true });

    // Language: picking vi changes the effective locale app-wide.
    await act(async () => {
      fireEvent.press(screen.getByTestId("appearance-language-option-vi"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("probe-locale").props.children).toBe("vi");
    });

    // Font size: large scales body text; the choice persists in kv.
    await act(async () => {
      fireEvent.press(screen.getByTestId("appearance-font-size-option-large"));
    });
    await waitFor(() => {
      const flat = StyleSheet.flatten(screen.getByTestId("probe-body").props.style);
      expect(flat.fontSize).toBeCloseTo(16 * 1.15, 5);
      expect(flat.lineHeight).toBeCloseTo(24 * 1.15, 5);
    });
    expect(getKvItem("appearance.fontSize")).toBe("large");

    // Bold text boosts body weight.
    await act(async () => {
      fireEvent(screen.getByTestId("appearance-bold-text-switch"), "onValueChange", true);
    });
    await waitFor(() => {
      const flat = StyleSheet.flatten(screen.getByTestId("probe-body").props.style);
      expect(flat.fontWeight).toBe("700");
    });

    // Reduce motion is a local-only persisted toggle.
    await act(async () => {
      fireEvent(screen.getByTestId("appearance-reduce-motion-switch"), "onValueChange", true);
    });
    await waitFor(() => {
      expect(screen.getByTestId("appearance-reduce-motion-switch").props.value).toBe(true);
    });
    expect(getKvItem("appearance.reduceMotion")).toBe("1");
  });
});

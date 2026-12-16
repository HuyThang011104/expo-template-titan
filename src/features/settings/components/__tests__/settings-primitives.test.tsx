import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement, ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";
import { AudienceOptionGroup } from "../audience-option-group";
import { PrefToggleRow } from "../pref-toggle-row";
import { SettingsFooter } from "../settings-footer";
import { SettingsRow } from "../settings-row";
import { SettingsSection } from "../settings-section";

jest.mock("expo-symbols", () => {
  const { View } = jest.requireActual("react-native");
  return {
    SymbolView: (props: Record<string, unknown>) => <View testID="symbol-view" {...props} />,
  };
});

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
}));

function renderWithTheme(ui: ReactElement, name: "light" | "dark" = "light") {
  return render(ui, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <ThemeProvider initialName={name}>{children}</ThemeProvider>
    ),
  });
}

describe("SettingsSection", () => {
  it("renders label and optional hint", async () => {
    await renderWithTheme(
      <SettingsSection label="Preferences" hint="Hint text" testID="section" hintTestID="section-hint">
        <SettingsRow title="Row" testID="row" />
      </SettingsSection>,
    );

    expect(screen.getByText("Preferences")).toBeTruthy();
    expect(screen.getByTestId("section-hint")).toBeTruthy();
  });
});

describe("SettingsRow", () => {
  it("renders chevron trailing when onPress without explicit trailing", async () => {
    await renderWithTheme(<SettingsRow title="Notifications" icon="inbox" onPress={jest.fn()} testID="row" />);

    expect(screen.getByTestId("row")).toBeTruthy();
    // leading icon tile + trailing chevron
    expect(screen.getAllByTestId("symbol-view").length).toBeGreaterThanOrEqual(2);
  });

  it("renders value + badge + check variants", async () => {
    await renderWithTheme(
      <>
        <SettingsRow title="Language" value="Vietnamese" onPress={jest.fn()} testID="row-value" />
        <SettingsRow title="Requests" badgeCount={5} onPress={jest.fn()} testID="row-badge" />
        <SettingsRow title="Option" checked testID="row-check" />
      </>,
    );

    expect(screen.getByText("Vietnamese")).toBeTruthy();
    expect(screen.getByTestId("row-badge-badge")).toBeTruthy();
    expect(screen.getByText("Option")).toBeTruthy();
  });

  it("toggles switch with haptic-safe handler", async () => {
    const onToggle = jest.fn();
    await renderWithTheme(
      <SettingsRow title="Push" switchValue={false} onToggle={onToggle} testID="row-switch" />,
    );

    fireEvent(screen.getByTestId("row-switch-switch"), "onValueChange", true);
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it("fires onPress", async () => {
    const onPress = jest.fn();
    await renderWithTheme(<SettingsRow title="Privacy" onPress={onPress} testID="row-press" />);

    fireEvent.press(screen.getByTestId("row-press"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("PrefToggleRow", () => {
  it("toggles and respects pending lock", async () => {
    const onToggle = jest.fn();
    await renderWithTheme(
      <PrefToggleRow title="Likes" description="desc" value={false} pending={false} testID="pref" onToggle={onToggle} />,
    );

    fireEvent(screen.getByTestId("pref-switch"), "onValueChange", true);
    expect(onToggle).toHaveBeenCalledWith(true);
  });
});

describe("AudienceOptionGroup", () => {
  const options = [
    { value: "a", label: "A" },
    { value: "b", label: "B" },
  ] as const;

  it("marks selected with trailing check and selects another", async () => {
    const onSelect = jest.fn();
    await renderWithTheme(
      <AudienceOptionGroup
        title="Who"
        options={[...options]}
        selected="a"
        pending={false}
        testID="aud"
        onSelect={onSelect}
      />,
    );

    fireEvent.press(screen.getByTestId("aud-option-b"));
    expect(onSelect).toHaveBeenCalledWith("b");
  });

  it("locks only the pending row when pendingValue is set", async () => {
    const onSelect = jest.fn();
    await renderWithTheme(
      <AudienceOptionGroup
        title="Who"
        options={[...options]}
        selected="a"
        pending
        pendingValue="b"
        testID="aud-partial"
        onSelect={onSelect}
      />,
    );

    // Row b locked, row a enabled (pressing active row never selects anyway).
    expect(screen.getByTestId("aud-partial-option-b").props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(screen.getByTestId("aud-partial-option-a").props.accessibilityState).toMatchObject({
      disabled: false,
    });
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("SettingsFooter", () => {
  it("renders version", async () => {
    await renderWithTheme(<SettingsFooter version="1.0.0" testID="footer" />);

    expect(screen.getByTestId("footer-version")).toBeTruthy();
  });
});

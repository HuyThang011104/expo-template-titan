/**
 * Appearance settings screen (S5).
 *
 * Owns theme + language (moved from the Account overview so Account stays
 * identity-only) plus local-only readability controls (font size, bold
 * text, reduce motion). Theme/language write the same shared preference
 * contexts the rest of the app reads, so a change here reflects everywhere
 * without a restart.
 */

import { useEffect } from "react";
import { StyleSheet, View } from "react-native";

import type { Locale } from "@/shared/i18n";
import { useLocale } from "@/shared/i18n/locale-provider";
import {
  Divider,
  Screen,
  useAppearancePreferences,
  useThemePreference,
  type FontSizePreference,
  type ThemePreference,
} from "@/shared/ui";

import { logAppearanceOpen } from "../analytics";
import { AudienceOptionGroup } from "../components/audience-option-group";
import { SettingsRow } from "../components/settings-row";
import { SettingsSection } from "../components/settings-section";

const FONT_SIZE_OPTIONS: { value: FontSizePreference; label: string; description: string }[] = [
  { value: "small", label: "Small", description: "Compact text everywhere" },
  { value: "default", label: "Default", description: "System-standard sizing" },
  { value: "large", label: "Large", description: "Easier to read" },
];

export function AppearanceSettingsScreen() {
  const { preference, setPreference } = useThemePreference();
  const { locale, setOverride } = useLocale();
  const { fontSize, setFontSize, boldText, setBoldText, reduceMotion, setReduceMotion } =
    useAppearancePreferences();

  useEffect(() => {
    logAppearanceOpen();
  }, []);

  return (
    <Screen testID="appearance-settings-screen" scroll>
      <View style={styles.root}>
      <AppearanceSection label="Light / dark" testID="appearance-theme-section">
        <AudienceOptionGroup<ThemePreference>
          title="Theme"
          options={[
            { value: "system", label: "Follow system" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
          selected={preference}
          pending={false}
          testID="appearance-theme"
          onSelect={setPreference}
        />
      </AppearanceSection>
      <AppearanceSection label="Language" testID="appearance-language-section">
        <AudienceOptionGroup<Locale>
          title="Display language"
          options={[
            { value: "vi", label: "Tiếng Việt" },
            { value: "en", label: "English" },
          ]}
          selected={locale === "vi" ? "vi" : "en"}
          pending={false}
          testID="appearance-language"
          onSelect={(value) => {
            setOverride(value);
          }}
        />
      </AppearanceSection>
      <AppearanceSection
        label="Text"
        hint="Font size and bold text apply to every screen instantly."
        testID="appearance-text-section"
      >
        <AudienceOptionGroup<FontSizePreference>
          title="Font size"
          options={FONT_SIZE_OPTIONS}
          selected={fontSize}
          pending={false}
          testID="appearance-font-size"
          onSelect={setFontSize}
        />
        <Divider inset={16} />
        <SettingsRow
          title="Bold text"
          subtitle="Use heavier weights for body text"
          icon="text"
          testID="appearance-bold-text"
          switchValue={boldText}
          onToggle={setBoldText}
        />
      </AppearanceSection>
      <AppearanceSection
        label="Motion"
        hint="Reduces non-essential animation for sensitive users."
        testID="appearance-motion-section"
      >
        <SettingsRow
          title="Reduce motion"
          subtitle="Minimize animated effects"
          icon="refresh"
          testID="appearance-reduce-motion"
          switchValue={reduceMotion}
          onToggle={setReduceMotion}
        />
      </AppearanceSection>
      </View>
    </Screen>
  );
}

function AppearanceSection({
  label,
  hint,
  testID,
  children,
}: {
  label: string;
  hint?: string;
  testID: string;
  children: React.ReactNode;
}) {
  return (
    <SettingsSection label={label} hint={hint} testID={testID} hintTestID={`${testID}-hint`}>
      {children}
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 16,
  },
});

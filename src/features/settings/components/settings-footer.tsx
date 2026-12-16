/**
 * Settings footer (S0): centered app version + legal hint.
 * Pure presentational; version comes from `expo-constants` at the call site.
 */

import { View } from "react-native";

import { Text, useTheme } from "@/shared/ui";

export type SettingsFooterProps = {
  version?: string;
  hint?: string;
  testID?: string;
};

export function SettingsFooter({ version, hint, testID }: SettingsFooterProps) {
  const theme = useTheme();

  if (!version && !hint) return null;

  return (
    <View
      testID={testID}
      style={{ alignItems: "center", gap: theme.space[1], paddingVertical: theme.space[4] }}
    >
      {version ? (
        <Text variant="caption" color="textTertiary" testID={testID ? `${testID}-version` : undefined}>
          Version {version}
        </Text>
      ) : null}
      {hint ? (
        <Text variant="caption" color="textTertiary" testID={testID ? `${testID}-hint` : undefined}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

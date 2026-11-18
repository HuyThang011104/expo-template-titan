/**
 * Adaptive settings section (S0).
 *
 * Native grouped container: `overline` label above a `Card`, optional `hint`
 * caption below. iOS renders inset-grouped; Android renders M3 tonal list —
 * the split is data (radius/padding), callers stay shared.
 * Drop-in replacement for `SettingsGroup` (kept as compat re-export).
 */

import type { ReactNode } from "react";
import { View } from "react-native";

import { Card, Text, useTheme } from "@/shared/ui";

export type SettingsSectionProps = {
  /** Omit for label-less groups (e.g. Log out). */
  label?: string;
  hint?: string;
  children: ReactNode;
  testID?: string;
  hintTestID?: string;
};

export function SettingsSection({ label, hint, children, testID, hintTestID }: SettingsSectionProps) {
  const theme = useTheme();

  return (
    <View style={{ gap: theme.space[2] }} testID={testID}>
      {label ? (
        <Text variant="overline" color="textSecondary" style={{ paddingHorizontal: theme.space[4] }}>
          {label}
        </Text>
      ) : null}
      <Card padding={0}>{children}</Card>
      {hint ? (
        <Text
          variant="caption"
          color="textSecondary"
          testID={hintTestID}
          style={{ paddingHorizontal: theme.space[4] }}
        >
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

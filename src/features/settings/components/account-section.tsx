/**
 * Account section shell (S2).
 *
 * Shared `Section` wrapper extracted from the legacy account screen so the
 * overview/security/sessions screens share one grouping style.
 */

import type { ReactNode } from "react";
import { View } from "react-native";

import { Text } from "@/shared/ui";

export type AccountSectionProps = {
  title: string;
  children: ReactNode;
  testID: string;
};

export function AccountSection({ title, children, testID }: AccountSectionProps) {
  return (
    <View style={{ gap: 8, paddingHorizontal: 16, paddingVertical: 12 }} testID={testID}>
      <Text variant="labelStrong" color="textSecondary">
        {title}
      </Text>
      {children}
    </View>
  );
}

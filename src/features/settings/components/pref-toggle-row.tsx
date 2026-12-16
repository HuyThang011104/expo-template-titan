/**
 * Notification pref toggle row (G2.3, PF9.1; S0 native polish).
 *
 * ListItem anatomy with a native trailing `Switch` tinted to `primary`.
 * The screen owns the mutation; a pending toggle locks only its own row.
 * Fires a best-effort selection haptic; failures are swallowed (web/tests).
 */

import * as Haptics from "expo-haptics";
import { Switch } from "react-native";

import { ListItem, useTheme } from "@/shared/ui";

export type PrefToggleRowProps = {
  title: string;
  description: string;
  value: boolean;
  pending: boolean;
  testID: string;
  onToggle: (next: boolean) => void;
};

function notify(): void {
  try {
    void Haptics.selectionAsync().catch(() => undefined);
  } catch {
    // Haptics unavailable — row still works.
  }
}

export function PrefToggleRow({
  title,
  description,
  value,
  pending,
  testID,
  onToggle,
}: PrefToggleRowProps) {
  const theme = useTheme();

  return (
    <ListItem
      title={title}
      subtitle={description}
      testID={testID}
      trailing={
        <Switch
          testID={`${testID}-switch`}
          accessibilityLabel={title}
          value={value}
          disabled={pending}
          trackColor={{ true: theme.color.primary }}
          onValueChange={(next) => {
            notify();
            onToggle(next);
          }}
        />
      }
    />
  );
}

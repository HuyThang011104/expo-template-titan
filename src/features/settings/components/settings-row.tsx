/**
 * Adaptive settings row (S0).
 *
 * Shared `ListItem` anatomy + platform-split leading icon tile:
 * iOS squircle (`radius.sm`), Android pill (`radius.full`).
 * Trailing is explicit: chevron / value / badge / switch / check.
 * Press/toggle fire a best-effort selection haptic; failures are swallowed
 * so the row never breaks in tests or on web.
 */

import * as Haptics from "expo-haptics";
import { Platform, StyleSheet, Switch, View } from "react-native";

import {
  Badge,
  Icon,
  ListItem,
  Text,
  useTheme,
  type IconName,
  type ThemeColorName,
} from "@/shared/ui";

export type SettingsRowTrailing =
  | { kind: "chevron" }
  | { kind: "value"; value: string }
  | { kind: "badge"; count: number }
  | { kind: "check"; checked: boolean }
  | {
      kind: "switch";
      value: boolean;
      pending?: boolean;
      onToggle: (next: boolean) => void;
      accessibilityLabel?: string;
    };

export type SettingsRowProps = {
  title: string;
  subtitle?: string;
  icon?: IconName;
  iconTint?: ThemeColorName;
  iconBackground?: ThemeColorName;
  trailing?: SettingsRowTrailing;
  value?: string;
  badgeCount?: number;
  checked?: boolean;
  switchValue?: boolean;
  switchPending?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  chevron?: boolean;
  onPress?: () => void;
  onToggle?: (next: boolean) => void;
  accessibilityLabel?: string;
  testID?: string;
};

function notify(): void {
  try {
    void Haptics.selectionAsync().catch(() => undefined);
  } catch {
    // Haptics unavailable (web/tests) — row still works.
  }
}

export function SettingsRow({
  title,
  subtitle,
  icon,
  iconTint = "primary",
  iconBackground = "primarySoft",
  trailing,
  value,
  badgeCount,
  checked,
  switchValue,
  switchPending = false,
  destructive = false,
  disabled = false,
  chevron,
  onPress,
  onToggle,
  accessibilityLabel,
  testID,
}: SettingsRowProps) {
  const theme = useTheme();

  const resolvedTrailing: SettingsRowTrailing | undefined =
    trailing ??
    (onToggle !== undefined && switchValue !== undefined
      ? {
          kind: "switch",
          value: switchValue,
          pending: switchPending,
          onToggle,
        }
      : checked !== undefined
        ? { kind: "check", checked }
        : badgeCount !== undefined
          ? { kind: "badge", count: badgeCount }
          : value !== undefined
            ? { kind: "value", value }
            : undefined);
  const showChevron = chevron ?? (onPress !== undefined && resolvedTrailing === undefined);

  const leading = icon ? (
    <View
      style={[
        styles.iconTile,
        {
          backgroundColor: theme.color[iconBackground],
          borderRadius: Platform.OS === "ios" ? theme.radius.sm : theme.radius.full,
        },
      ]}
    >
      <Icon name={icon} size="md" color={iconTint} decorative />
    </View>
  ) : undefined;

  const trailingNode = (() => {
    if (resolvedTrailing?.kind === "switch") {
      return (
        <Switch
          testID={testID ? `${testID}-switch` : undefined}
          accessibilityLabel={resolvedTrailing.accessibilityLabel ?? title}
          value={resolvedTrailing.value}
          disabled={disabled || resolvedTrailing.pending}
          onValueChange={(next) => {
            notify();
            resolvedTrailing.onToggle(next);
          }}
          trackColor={{ true: theme.color.primary }}
        />
      );
    }
    if (resolvedTrailing?.kind === "check") {
      return resolvedTrailing.checked ? (
        <Icon name="check" size="md" color="primary" decorative={false} accessibilityLabel={`${title} selected`} />
      ) : null;
    }
    if (resolvedTrailing?.kind === "badge") {
      return <Badge count={resolvedTrailing.count} testID={testID ? `${testID}-badge` : undefined} />;
    }
    if (resolvedTrailing?.kind === "value") {
      return (
        <View style={styles.valueWrap}>
          <Text variant="body" color="textSecondary" numberOfLines={1}>
            {resolvedTrailing.value}
          </Text>
          {showChevron ? <Icon name="chevronRight" size="md" color="textTertiary" decorative /> : null}
        </View>
      );
    }
    if (showChevron || resolvedTrailing?.kind === "chevron") {
      return <Icon name="chevronRight" size="md" color="textTertiary" decorative />;
    }
    return undefined;
  })();

  return (
    <ListItem
      title={title}
      titleVariant={destructive ? "bodyStrong" : "body"}
      subtitle={subtitle}
      leading={leading}
      trailing={trailingNode}
      onPress={
        onPress
          ? () => {
              notify();
              onPress();
            }
          : undefined
      }
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  iconTile: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  valueWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
});

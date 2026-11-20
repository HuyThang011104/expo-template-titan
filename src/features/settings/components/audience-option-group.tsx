/**
 * Audience option group (G2.3 privacy; S0 native polish).
 *
 * Presentational radio list: title + options, selected marked with a
 * trailing native checkmark. The screen owns the mutation.
 * `pending` locks the whole group (legacy); `pendingValue` locks only the
 * row being saved — prefer `pendingValue` for per-row native behavior.
 */

import * as Haptics from "expo-haptics";
import { Pressable, StyleSheet, View } from "react-native";

import { Icon, Text, useTheme } from "@/shared/ui";

export type AudienceOption<T extends string> = {
  value: T;
  label: string;
  description?: string;
};

export type AudienceOptionGroupProps<T extends string> = {
  title: string;
  options: AudienceOption<T>[];
  selected: T;
  pending: boolean;
  /** When set, only this row is locked; `pending` stays as group fallback. */
  pendingValue?: T | null;
  testID: string;
  onSelect: (value: T) => void;
};

function notify(): void {
  try {
    void Haptics.selectionAsync().catch(() => undefined);
  } catch {
    // Haptics unavailable — selection still works.
  }
}

export function AudienceOptionGroup<T extends string>({
  title,
  options,
  selected,
  pending,
  pendingValue,
  testID,
  onSelect,
}: AudienceOptionGroupProps<T>) {
  const theme = useTheme();

  return (
    <View style={[styles.group, { paddingHorizontal: theme.space[4] }]} testID={testID}>
      <Text variant="labelStrong" color="textSecondary">
        {title}
      </Text>
      {options.map((option) => {
        const active = option.value === selected;
        const rowPending = pendingValue !== undefined ? pendingValue === option.value : pending;
        return (
          <Pressable
            key={option.value}
            testID={`${testID}-option-${option.value}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, disabled: rowPending }}
            disabled={rowPending}
            onPress={() => {
              if (!active) {
                notify();
                onSelect(option.value);
              }
            }}
            style={[styles.option, { gap: theme.space[3] }]}
          >
            <View style={[styles.texts, { gap: theme.space[1] }]}>
              <Text variant={active ? "labelStrong" : "body"}>{option.label}</Text>
              {option.description ? (
                <Text variant="caption" color="textSecondary">
                  {option.description}
                </Text>
              ) : null}
            </View>
            <View style={styles.check}>
              {active ? (
                <Icon name="check" size="md" color="primary" accessibilityLabel={`${option.label} selected`} />
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: 4,
    paddingVertical: 12,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    paddingVertical: 8,
  },
  check: {
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  texts: {
    flex: 1,
  },
});

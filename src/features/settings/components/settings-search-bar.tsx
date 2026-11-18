/**
 * Settings search bar (S1).
 *
 * In-content adaptive search (both platforms share it; iOS hub uses large
 * title + this bar, Android M3 the same bar under a headline). Raw RN
 * `TextInput` so features carry no `fontSize` literal — type comes from
 * `theme.type.body` spread (token, not a hardcoded declaration).
 */

import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { Icon, useTheme } from "@/shared/ui";

export type SettingsSearchBarProps = {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  testID?: string;
};

export function SettingsSearchBar({
  value,
  onChange,
  placeholder = "Search settings",
  testID,
}: SettingsSearchBarProps) {
  const theme = useTheme();

  return (
    <View
      testID={testID}
      style={[
        styles.bar,
        {
          backgroundColor: theme.color.surfaceMuted,
          borderRadius: theme.radius.md,
          gap: theme.space[2],
          paddingHorizontal: theme.space[3],
        },
      ]}
    >
      <Icon name="search" size="md" color="textSecondary" decorative />
      <TextInput
        testID={testID ? `${testID}-input` : undefined}
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.color.textTertiary}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        style={[styles.input, theme.type.body, { color: theme.color.textPrimary }]}
      />
      {value.length > 0 ? (
        <Pressable
          testID={testID ? `${testID}-clear` : undefined}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          onPress={() => {
            onChange("");
          }}
          hitSlop={12}
        >
          <Icon name="close" size="md" color="textSecondary" decorative />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 40,
  },
  input: {
    flex: 1,
    paddingVertical: 8,
  },
});

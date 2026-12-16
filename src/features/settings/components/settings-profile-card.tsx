/**
 * Settings profile card (S1).
 *
 * Identity header for the hub: avatar + display name + @handle, chevron
 * trailing. Tap opens edit-profile (route owned by the screen).
 */

import * as Haptics from "expo-haptics";
import { Pressable, StyleSheet, View } from "react-native";

import { Avatar, Card, Icon, Text, useTheme } from "@/shared/ui";

export type SettingsProfileCardProps = {
  displayName: string;
  avatarUrl?: string | null;
  handle: string;
  onPress: () => void;
  testID?: string;
};

export function SettingsProfileCard({
  displayName,
  avatarUrl,
  handle,
  onPress,
  testID,
}: SettingsProfileCardProps) {
  const theme = useTheme();

  return (
    <Card padding={4} testID={testID}>
      <Pressable
        testID={testID ? `${testID}-button` : undefined}
        accessibilityRole="button"
        accessibilityLabel={`View profile, ${displayName}`}
        onPress={() => {
          try {
            void Haptics.selectionAsync().catch(() => undefined);
          } catch {
            // Haptics unavailable — navigation still works.
          }
          onPress();
        }}
        style={[styles.row, { gap: theme.space[3] }]}
      >
        <Avatar displayName={displayName} avatarUrl={avatarUrl} size={48} />
        <View style={[styles.texts, { gap: theme.space[1] }]}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {displayName}
          </Text>
          <Text variant="caption" color="textSecondary" numberOfLines={1}>
            @{handle}
          </Text>
        </View>
        <Icon name="chevronRight" size="md" color="textTertiary" decorative />
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  texts: {
    flex: 1,
  },
});

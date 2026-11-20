import { Stack } from "expo-router";

import { useTheme } from "@/shared/ui";
import { headerOptions } from "@/shared/ui/navigation/header-options";

/** Deep links into a sub-setting still get the Settings hub below them. */
export const unstable_settings = {
  initialRouteName: "index",
};

/**
 * Settings stack (not a modal).
 * URLs: `/settings`, `/settings/notifications`, `/settings/appearance`,
 * `/settings/storage`, `/settings/support`, `/settings/privacy/*`,
 * `/settings/account/*`. Native header + back stack; see docs/design-system.md 7.9.
 */
export default function SettingsLayout() {
  const theme = useTheme();

  return (
    <Stack>
      <Stack.Screen
        name="index"
        options={headerOptions(theme, { title: "Settings", large: true })}
      />
      <Stack.Screen
        name="notifications"
        options={headerOptions(theme, { title: "Notifications" })}
      />
      <Stack.Screen
        name="appearance"
        options={headerOptions(theme, { title: "Appearance" })}
      />
      <Stack.Screen
        name="storage"
        options={headerOptions(theme, { title: "Storage & Data" })}
      />
      <Stack.Screen
        name="support"
        options={headerOptions(theme, { title: "Help & Legal" })}
      />
      {/* Privacy + Account own nested stacks (S2/S3); hide the parent header to avoid doubling. */}
      <Stack.Screen name="privacy" options={{ headerShown: false }} />
      <Stack.Screen name="account" options={{ headerShown: false }} />
    </Stack>
  );
}

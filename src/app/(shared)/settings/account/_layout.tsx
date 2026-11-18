import { Stack } from "expo-router";

import { useTheme } from "@/shared/ui";
import { headerOptions } from "@/shared/ui/navigation/header-options";

/**
 * Account stack (S2). Owns per-screen native headers; the parent settings
 * stack hides its header for this child to avoid a double header.
 * URLs: `/settings/account`, `/settings/account/security`,
 * `/settings/account/sessions`, `/settings/account/personal-info`.
 */
export default function AccountLayout() {
  const theme = useTheme();

  return (
    <Stack>
      <Stack.Screen name="index" options={headerOptions(theme, { title: "Account" })} />
      <Stack.Screen
        name="security"
        options={headerOptions(theme, { title: "Password & Security" })}
      />
      <Stack.Screen name="sessions" options={headerOptions(theme, { title: "Sessions" })} />
      <Stack.Screen
        name="personal-info"
        options={headerOptions(theme, { title: "Personal info" })}
      />
    </Stack>
  );
}

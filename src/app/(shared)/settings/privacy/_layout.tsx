import { Stack } from "expo-router";

import { useTheme } from "@/shared/ui";
import { headerOptions } from "@/shared/ui/navigation/header-options";

/**
 * Privacy stack (S3). Owns per-screen native headers; the parent settings
 * stack hides its header for this child to avoid a double header.
 * URLs: `/settings/privacy`, `/settings/privacy/blocked`.
 */
export default function PrivacyLayout() {
  const theme = useTheme();

  return (
    <Stack>
      <Stack.Screen name="index" options={headerOptions(theme, { title: "Privacy" })} />
      <Stack.Screen
        name="blocked"
        options={headerOptions(theme, { title: "Blocked & muted" })}
      />
    </Stack>
  );
}

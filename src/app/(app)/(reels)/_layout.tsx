import { Stack } from "expo-router";

import { useTheme } from "@/shared/ui";
import { headerOptions } from "@/shared/ui/navigation/header-options";

/**
 * Stack inside the reels tab.
 * Placeholder screen only; real pager plugs in later.
 */
export default function ReelsLayout() {
  const theme = useTheme();

  return (
    <Stack>
      <Stack.Screen name="index" options={headerOptions(theme, { title: "Reels" })} />
    </Stack>
  );
}

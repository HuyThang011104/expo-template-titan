import { EmptyState, Screen } from "@/shared/ui";

/**
 * Reels placeholder (short video).
 * Real vertical pager + autoplay plugs in here later;
 * the tab + route exist now so NativeTabs stays static.
 */
export function ReelsScreen() {
  return (
    <Screen testID="reels-screen">
      <EmptyState
        icon="film"
        title="Reels coming soon"
        description="Short videos will live here."
        testID="reels-empty"
      />
    </Screen>
  );
}

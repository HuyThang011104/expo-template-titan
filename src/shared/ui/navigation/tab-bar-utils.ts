import type { GlassTabItem } from "./glass-tab-bar.types";

export const TAB_SEGMENTS = new Set([
  "(home)",
  "(search)",
  "(inbox)",
  "(profile)",
]);

export function shouldShowTabBar(segments: readonly string[]): boolean {
  const tabSegmentIndex = segments.findIndex((segment) =>
    TAB_SEGMENTS.has(segment),
  );
  return tabSegmentIndex !== -1 && segments.length === tabSegmentIndex + 1;
}

export function resolveActiveSlot(
  items: readonly GlassTabItem[],
  segments: readonly string[],
  createSlotIndex: number,
): number {
  const activeIndex = items.findIndex((item) =>
    segments.includes(item.segment),
  );
  if (activeIndex < 0) return 0;
  return activeIndex < createSlotIndex ? activeIndex : activeIndex + 1;
}

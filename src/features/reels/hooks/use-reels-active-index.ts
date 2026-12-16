/**
 * Reels active-index selector (R0).
 *
 * Pure function so the "exactly one active" policy is unit-testable without
 * a native pager. Unlike the feed (`pickActiveVideoId`), the pager owns the
 * selection via `onPageSelected` — no viewability guessing.
 */

import { useCallback, useState } from "react";

/** Clamp the pager's selected position into `[0, count)`. Empty → 0. */
export function pickReelsActiveIndex(position: number | null | undefined, count: number): number {
  if (!Number.isInteger(count) || count <= 0) return 0;
  if (!Number.isInteger(position)) return 0;
  const index = position as number;
  if (index < 0) return 0;
  if (index >= count) return count - 1;
  return index;
}

export function useReelsActiveIndex(count: number) {
  const [activeIndex, setActiveIndex] = useState(0);

  const onPageSelected = useCallback(
    (position: number) => {
      setActiveIndex(pickReelsActiveIndex(position, count));
    },
    [count],
  );

  const safeActive = pickReelsActiveIndex(activeIndex, count);

  return { activeIndex: safeActive, onPageSelected, setActiveIndex };
}

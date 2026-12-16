/**
 * Single-active-video selector (F7a, VF3).
 *
 * Pure function so the "never autoplay many" policy is unit-testable
 * without a native player. The feed passes FlashList viewable ids in
 * order; the first video wins. Non-video ids are ignored.
 *
 * VF3: only single-video posts (`mediaCount === 1`) are eligible.
 * Multi-media posts render a static `MediaGrid` (no player consumes
 * `isActive`), so marking them active wastes the slot and starves the
 * real single video below. Missing metadata (`undefined`) is skipped
 * (cache miss → never active) instead of guessing.
 */

export type FeedMediaKind = "image" | "video" | "none";

export type FeedMediaMeta = {
  kind: FeedMediaKind;
  /** Number of media items on the post; only `1` can autoplay in feed. */
  mediaCount: number;
};

export function pickActiveVideoId(
  viewableIds: string[],
  kindById: ReadonlyMap<string, FeedMediaKind | FeedMediaMeta>,
): string | null {
  for (const id of viewableIds) {
    const meta = kindById.get(id);
    if (meta === "video") return id;
    if (
      meta &&
      typeof meta === "object" &&
      meta.kind === "video" &&
      meta.mediaCount === 1
    ) {
      return id;
    }
  }
  return null;
}

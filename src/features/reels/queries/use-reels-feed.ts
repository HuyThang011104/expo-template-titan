/**
 * Reels feed query (R0, TBD-backend).
 *
 * - Proposed contract `GET /api/feed/reels` (spec `docs/spec/reels.md` §0.2);
 *   `openapi.json` has no such path yet, so `endpoints.reelsFeed()` is marked
 *   TBD and the mock in `shared/api/mock-handlers` serves the shape.
 * - Page shape mirrors `HomeFeedPage`: `{ postIds, nextCursor }`.
 * - Only single-video READY posts enter the pager (D1/D16). Invalid items and
 *   non-READY videos are skipped without failing the page (same rule as home).
 */

import { useInfiniteQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { fetchPost, hydratePost, parsePost, type Post } from "@/entities/post";
import { client, endpoints, unwrapData } from "@/shared/api";
import { logger } from "@/shared/observability/logger";
import { queryKeys } from "@/shared/query";

export type ReelsPage = {
  postIds: string[];
  nextCursor: string | null;
};

export type ReelsFetchOptions = {
  fetchImpl?: typeof fetch;
};

/** Canonical reels eligibility: exactly one READY video with a playback URL. */
export function isReelsPost(post: Post): boolean {
  if (post.media.length !== 1) return false;
  const [media] = post.media;
  return (
    media?.kind === "video" && media.status === "READY" && typeof media.playbackUrl === "string" && media.playbackUrl.length > 0
  );
}

export async function fetchReelsPage(
  qc: QueryClient,
  cursor: string | null,
  opts: ReelsFetchOptions = {},
): Promise<ReelsPage> {
  const payload = await client.get<unknown>(endpoints.reelsFeed(cursor), {
    fetchImpl: opts.fetchImpl,
  });
  const data = unwrapData<{ items?: unknown; nextCursor?: unknown }>(payload);

  if (data === null || typeof data !== "object" || !Array.isArray(data.items)) {
    logger.warn("[reels] invalid page shape", { cursor });
    throw new Error("[reels] Invalid reels page");
  }

  const raw = data as { items: unknown[]; nextCursor?: unknown };
  const postIds: string[] = [];
  for (const item of raw.items) {
    const parsed = parsePost(item);
    // R0: bad items never fail the page; non-READY videos are server-filtered
    // but skipped client-side too if they leak through the mock.
    if (!parsed || !isReelsPost(parsed)) continue;
    postIds.push(hydratePost(qc, parsed).postId);
  }

  return {
    postIds,
    nextCursor: typeof raw.nextCursor === "string" ? raw.nextCursor : null,
  };
}

export function useReelsFeed(opts: ReelsFetchOptions = {}) {
  const qc = useQueryClient();
  const infinite = useInfiniteQuery({
    queryKey: queryKeys.reelsFeed(),
    queryFn: ({ pageParam }) => fetchReelsPage(qc, pageParam, opts),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage: ReelsPage) => lastPage.nextCursor ?? undefined,
  });

  const postIds = (infinite.data?.pages ?? []).flatMap((page) => page.postIds);

  /** Warm the canonical post so detail opens without loading. */
  const prefetchPost = (id: string): void => {
    void qc.prefetchQuery({
      queryKey: queryKeys.post(id),
      queryFn: async () => {
        const post = await fetchPost(id, opts);
        if (!post) throw new Error(`Invalid post ${id}`);
        return post;
      },
      staleTime: 30_000,
    });
  };

  return { ...infinite, postIds, prefetchPost };
}

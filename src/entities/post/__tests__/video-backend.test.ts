/**
 * P3 backend video playback: mock E2E for PUBLIC/RESTRICTED HLS, signed URL
 * expiry → refresh, and PROCESSING/FAILED/null states that must not break
 * the post list.
 */

import { createMockFetch } from "../../../shared/api/mock-handlers";
import { createQueryClient } from "../../../shared/query/query-client";
import { mockFailedVideoPost, mockProcessingVideoPost } from "../__fixtures__";
import { fetchPost } from "../api";
import {
  getPostData,
  hydratePost,
  isVideoUrlExpired,
  refreshPostVideo,
} from "../cache";

const fetchImpl = () => createMockFetch({ delayMs: 0 });

describe("backend video playback (mock E2E)", () => {
  it("hydrates PUBLIC READY HLS without expiry", async () => {
    const post = await fetchPost("feed-p-5", { fetchImpl: fetchImpl() });

    expect(post).not.toBeNull();
    expect(post?.media[0]).toMatchObject({
      kind: "video",
      status: "READY",
      visibility: "PUBLIC",
    });
    expect(post?.media[0]?.kind === "video" ? post.media[0].playbackUrl : null)
      .toContain(".m3u8");
    expect(post ? isVideoUrlExpired(post) : null).toBe(false);
  });

  it("hydrates RESTRICTED READY with a future signed expiry", async () => {
    const post = await fetchPost("feed-p-14", { fetchImpl: fetchImpl() });

    expect(post?.media[0]).toMatchObject({
      kind: "video",
      status: "READY",
      visibility: "RESTRICTED",
    });
    const media = post?.media[0];
    expect(media?.kind === "video" ? media.expiresAt : null).not.toBeNull();
    expect(post ? isVideoUrlExpired(post) : null).toBe(false);
  });

  it("refreshes an expired signed URL through the canonical cache", async () => {
    const qc = createQueryClient();
    const stale = await fetchPost("feed-p-14", { fetchImpl: fetchImpl() });
    expect(stale).not.toBeNull();
    if (!stale) throw new Error("expected a restricted video post");
    const expiredPost = {
      ...stale,
      media: stale.media.map((item) =>
        item.kind === "video"
          ? {
              ...item,
              displayUrl:
                item.displayUrl?.kind === "video-restricted"
                  ? { ...item.displayUrl, expiresAt: "2020-01-01T00:00:00.000Z" }
                  : item.displayUrl,
              expiresAt: "2020-01-01T00:00:00.000Z",
            }
          : item,
      ),
    };
    hydratePost(qc, expiredPost);
    expect(isVideoUrlExpired(expiredPost)).toBe(true);

    const refreshed = await refreshPostVideo(qc, expiredPost.id, {
      fetchImpl: fetchImpl() as unknown as typeof fetch,
    });
    expect(refreshed).not.toBeNull();
    expect(refreshed ? isVideoUrlExpired(refreshed) : null).toBe(false);
  });

  it("keeps PROCESSING, FAILED, and null states parseable", async () => {
    const qc = createQueryClient();
    hydratePost(qc, mockProcessingVideoPost);
    const failed = await fetchPost("feed-p-31", { fetchImpl: fetchImpl() });

    expect(getPostData(qc, mockProcessingVideoPost.id)?.media[0]).toMatchObject({
      kind: "video",
      status: "PROCESSING",
      playbackUrl: null,
    });
    expect(failed?.media[0]).toMatchObject({
      kind: "video",
      status: "FAILED",
      playbackUrl: null,
    });
    hydratePost(qc, mockFailedVideoPost);
    expect(
      getPostData(qc, mockFailedVideoPost.id)?.media[0],
    ).toMatchObject({ kind: "video", status: "FAILED" });
    expect(isVideoUrlExpired(mockProcessingVideoPost)).toBe(false);
    expect(failed ? isVideoUrlExpired(failed) : null).toBe(false);
  });
});

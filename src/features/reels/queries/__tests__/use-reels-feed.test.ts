/**
 * R0 reels feed tests: valid page → ids, bad items skipped,
 * cursor null handling, READY-only filtering.
 */

import type { QueryClient } from "@tanstack/react-query";

import { getPostData, type Post } from "../../../../entities/post";
import { createMockFetch } from "../../../../shared/api/mock-handlers";
import { createQueryClient } from "../../../../shared/query/query-client";
import { fetchReelsPage, isReelsPost } from "../use-reels-feed";

jest.mock("../../../../shared/storage/secure", () => ({
  getSecureItem: jest.fn(async () => null),
  setSecureItem: jest.fn(async () => {}),
  deleteSecureItem: jest.fn(async () => {}),
}));

jest.mock("expo-splash-screen", () => ({
  hideAsync: jest.fn(async () => {}),
  preventAutoHideAsync: jest.fn(async () => {}),
}));

function videoMedia(status: "READY" | "PROCESSING", visibility: "PUBLIC" | "RESTRICTED") {
  const displayUrl =
    visibility === "PUBLIC"
      ? {
          kind: "video-public" as const,
          mediaId: "m-test",
          visibility: "PUBLIC" as const,
          playbackUrl: "https://cdn.example/media/m-test/playlist.m3u8",
          thumbnailUrl: "https://picsum.photos/seed/reel-test/540/960",
        }
      : {
          kind: "video-restricted" as const,
          mediaId: "m-test",
          visibility: "RESTRICTED" as const,
          playbackUrl: "https://cdn.example/media/m-test/playlist.m3u8?token=abc",
          thumbnailUrl: "https://picsum.photos/seed/reel-test/540/960",
          expiresAt: "2026-09-09T15:00:00.000Z",
        };
  return {
    kind: "video" as const,
    mediaId: "m-test",
    displayUrl,
    status,
    visibility,
    playbackUrl: status === "READY" ? displayUrl.playbackUrl : null,
    thumbnailUrl: "https://picsum.photos/seed/reel-test/540/960",
    expiresAt: visibility === "RESTRICTED" ? "2026-09-09T15:00:00.000Z" : null,
  };
}

function readyPublicPost(): Post {
  return {
    id: "reel-test-public",
    authorId: "u-1",
    body: "Reels public clip.",
    media: [videoMedia("READY", "PUBLIC")],
    likeCount: 3,
    likedByMe: false,
    visibilityScope: "PUBLIC",
    createdAt: "2026-09-09T09:00:00.000Z",
  };
}

function readyRestrictedPost(): Post {
  return {
    id: "reel-test-restricted",
    authorId: "u-1",
    body: "Reels restricted clip.",
    media: [videoMedia("READY", "RESTRICTED")],
    likeCount: 3,
    likedByMe: false,
    visibilityScope: "PUBLIC",
    createdAt: "2026-09-09T09:10:00.000Z",
  };
}

function processingPost(): Post {
  return {
    id: "reel-test-processing",
    authorId: "u-1",
    body: "Reels processing clip.",
    media: [
      {
        kind: "video",
        mediaId: "m-test-processing",
        displayUrl: null,
        status: "PROCESSING",
        visibility: null,
        playbackUrl: null,
        thumbnailUrl: null,
        expiresAt: null,
      },
    ],
    likeCount: 0,
    likedByMe: false,
    visibilityScope: "PUBLIC",
    createdAt: "2026-09-09T09:20:00.000Z",
  };
}

function setup(): { qc: QueryClient; fetchImpl: typeof fetch } {
  return { qc: createQueryClient(), fetchImpl: createMockFetch({ delayMs: 0 }) };
}

describe("fetchReelsPage", () => {
  it("hydrates a valid page with READY ids only", async () => {
    const { qc, fetchImpl } = setup();
    const page = await fetchReelsPage(qc, null, { fetchImpl });
    // Mock returns PUBLIC (reel-1) + RESTRICTED READY + 1 PROCESSING leak.
    expect(page.postIds).toContain("reel-1");
    expect(page.postIds).toContain("feed-p-14");
    expect(page.postIds).not.toContain("feed-p-27");
    expect(page.nextCursor).toBeNull();
    const first = getPostData(qc, page.postIds[0] ?? "");
    expect(first?.id).toBe(page.postIds[0]);
  });

  it("skips invalid items without failing the page", async () => {
    const { qc } = setup();
    const badFetch = (async () => {
      const body = JSON.stringify({
        success: true,
        statusCode: 200,
        path: "/api/feed/reels",
        timestamp: new Date().toISOString(),
        data: {
          items: [{ id: "broken" }, { id: "feed-p-5", actorId: "u-1" }],
          nextCursor: null,
        },
      });
      return new Response(body, { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;
    const page = await fetchReelsPage(qc, null, { fetchImpl: badFetch });
    expect(page.postIds).toEqual([]);
    expect(page.nextCursor).toBeNull();
  });

  it("throws on an invalid page shape", async () => {
    const { qc } = setup();
    const badFetch = (async () =>
      new Response(JSON.stringify({ nope: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch;
    await expect(fetchReelsPage(qc, null, { fetchImpl: badFetch })).rejects.toThrow(
      "[reels] Invalid reels page",
    );
  });
});

describe("isReelsPost", () => {
  it("accepts PUBLIC and RESTRICTED READY single videos", () => {
    expect(isReelsPost(readyPublicPost())).toBe(true);
    expect(isReelsPost(readyRestrictedPost())).toBe(true);
  });

  it("rejects PROCESSING videos", () => {
    expect(isReelsPost(processingPost())).toBe(false);
  });
});

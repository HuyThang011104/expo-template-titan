/**
 * Tests for F1.0 create-post: input schema, `createPostRemote` mock,
 * and `addCreatedPost` canonical prepend (no full invalidate).
 */

import type { InfiniteData } from "@tanstack/react-query";

import { createMockFetch } from "../../../shared/api/mock-handlers";
import { createQueryClient } from "../../../shared/query/query-client";
import { queryKeys } from "../../../shared/query/query-keys";
import { mockPost1 } from "../__fixtures__";
import { createContentPostRemote, createPostRemote, fetchPost } from "../api";
import { addCreatedPost, getPostData } from "../cache";
import type { Post } from "../model";
import { parseCreateContentPostRequest, parseCreatePostInput } from "../schema";

type FeedPage = { postIds: string[]; nextCursor: string | null };

function seedFeed(qc: ReturnType<typeof createQueryClient>, postIds: string[]): void {
  qc.setQueryData<InfiniteData<FeedPage, string | null>>(queryKeys.homeFeed(), {
    pages: [{ postIds, nextCursor: null }],
    pageParams: [null],
  });
}

function readFeedIds(qc: ReturnType<typeof createQueryClient>): string[] {
  const data = qc.getQueryData<InfiniteData<FeedPage, string | null>>(queryKeys.homeFeed());
  return (data?.pages ?? []).flatMap((page) => page.postIds);
}

describe("parseCreatePostInput", () => {
  it("accepts text + media ids with trimming", () => {
    expect(parseCreatePostInput({ body: "  hello  ", mediaIds: ["m1"] })).toEqual({
      body: "hello",
      mediaIds: ["m1"],
    });
  });

  it("accepts an empty caption when media is attached", () => {
    expect(parseCreatePostInput({ body: "   ", mediaIds: ["m1"] })).toEqual({
      body: "",
      mediaIds: ["m1"],
    });
  });

  it("rejects empty caption without media, overlong body, and >4 media (no throw)", () => {
    expect(parseCreatePostInput({ body: "   ", mediaIds: [] })).toBeNull();
    expect(parseCreatePostInput({ body: "x".repeat(281), mediaIds: [] })).toBeNull();
    expect(parseCreatePostInput({ body: "ok", mediaIds: ["1", "2", "3", "4", "5"] })).toBeNull();
  });
});

describe("createPostRemote (mock)", () => {
  it("creates a post via POST /posts", async () => {
    const post = await createPostRemote("hello feed", [], {
      fetchImpl: createMockFetch({ delayMs: 0 }),
    });
    expect(post).not.toBeNull();
    expect(post?.body).toBe("hello feed");
    expect(post?.likeCount).toBe(0);
    expect(post?.likedByMe).toBe(false);
  });

  it("creates a media-only post with an empty caption", async () => {
    const post = await createPostRemote("", ["m1"], {
      fetchImpl: createMockFetch({ delayMs: 0 }),
    });
    expect(post).not.toBeNull();
    expect(post?.body).toBe("");
    expect(post?.media).toHaveLength(1);
  });

  it("throws on invalid input (mock 400)", async () => {
    await expect(
      createPostRemote("", [], { fetchImpl: createMockFetch({ delayMs: 0 }) }),
    ).rejects.toThrow();
  });
});

describe("createContentPostRemote (P2 contract)", () => {
  it("sends the new body and hydrates {postId}", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const fetchImpl = (async (input: unknown, init?: { body?: unknown }) => {
      const url = String(input);
      const body =
        typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : init?.body;
      calls.push({ url, body });
      if (url.endsWith("/api/content/posts")) {
        return new Response(
          JSON.stringify({
            success: true,
            statusCode: 201,
            path: "/api/content/posts",
            timestamp: "2026-11-09T10:00:00.000Z",
            data: { postId: "p-9" },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          statusCode: 200,
          path: "/api/content/posts/p-9",
          timestamp: "2026-11-09T10:00:00.000Z",
          data: {
            id: "p-9",
            actorId: "u-1",
            content: "Hello",
            media: [],
            reactionCount: 0,
            visibilityScope: "PUBLIC",
            createdAt: "2026-11-09T10:00:00.000Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const postId = await createContentPostRemote(
      {
        ownerType: "USER",
        ownerId: "u-1",
        visibilityScope: "PUBLIC",
        visibilityRefId: null,
        content: "Hello",
        mediaIds: ["med_video"],
        clientRequestId: "batch-1",
        poll: null,
        publishImmediately: true,
      },
      { fetchImpl },
    );
    expect(postId).toBe("p-9");
    expect(calls[0]?.body).toEqual({
      ownerType: "USER",
      ownerId: "u-1",
      visibilityScope: "PUBLIC",
      visibilityRefId: null,
      content: "Hello",
      mediaIds: ["med_video"],
      clientRequestId: "batch-1",
      poll: null,
      publishImmediately: true,
    });

    const post = await fetchPost(postId ?? "", { fetchImpl });
    expect(post?.body).toBe("Hello");
  });

  it("rejects coverMediaId outside the USER single-media rule (mock 400)", async () => {
    const base = {
      ownerType: "USER" as const,
      ownerId: "u-1",
      visibilityScope: "PUBLIC" as const,
      visibilityRefId: null,
      content: "Hello",
      mediaIds: ["med_video"],
      clientRequestId: "cover-scope",
      poll: null,
      publishImmediately: true as const,
    };

    await expect(
      createContentPostRemote(
        { ...base, coverMediaId: "nope", clientRequestId: "cover-scope-1" },
        { fetchImpl: createMockFetch({ delayMs: 0 }) },
      ),
    ).rejects.toThrow();
    await expect(
      createContentPostRemote(
        {
          ...base,
          mediaIds: ["m-1", "m-2"],
          coverMediaId: "nope",
          clientRequestId: "cover-scope-2",
        },
        { fetchImpl: createMockFetch({ delayMs: 0 }) },
      ),
    ).rejects.toThrow();
  });
});

describe("parseCreateContentPostRequest (P4 cover rules)", () => {
  const base = {
    ownerType: "USER" as const,
    ownerId: "u-1",
    visibilityScope: "PUBLIC" as const,
    visibilityRefId: null,
    content: "Hello",
    mediaIds: ["med_video"],
    clientRequestId: "batch-1",
    poll: null,
    publishImmediately: true as const,
  };

  it("accepts a system-frame post without a cover", () => {
    expect(parseCreateContentPostRequest(base)).toEqual(base);
  });

  it("accepts a custom cover for exactly one USER video", () => {
    expect(
      parseCreateContentPostRequest({ ...base, coverMediaId: "med_cover" }),
    ).toMatchObject({ coverMediaId: "med_cover" });
  });

  it("rejects forbidden fields and non-USER or multi-media covers", () => {
    expect(
      parseCreateContentPostRequest({ ...base, schoolId: "s-1" }),
    ).toBeNull();
    expect(
      parseCreateContentPostRequest({
        ...base,
        coverMediaId: "med_cover",
        mediaIds: ["m-1", "m-2"],
      }),
    ).toBeNull();
    expect(
      parseCreateContentPostRequest({
        ...base,
        ownerType: "PAGE",
        coverMediaId: "med_cover",
      }),
    ).toBeNull();
  });
});

describe("addCreatedPost", () => {
  const newPost: Post = {
    ...mockPost1,
    id: "p-new-1",
    body: "fresh post",
    likeCount: 0,
    likedByMe: false,
  };

  it("writes canonical + prepends page 0", () => {
    const qc = createQueryClient();
    seedFeed(qc, ["p-1", "p-2"]);

    addCreatedPost(qc, newPost);

    expect(getPostData(qc, "p-new-1")).toEqual(newPost);
    expect(readFeedIds(qc)).toEqual(["p-new-1", "p-1", "p-2"]);
  });

  it("dedupes when the id is already first", () => {
    const qc = createQueryClient();
    seedFeed(qc, ["p-new-1", "p-1"]);

    addCreatedPost(qc, newPost);
    addCreatedPost(qc, newPost);

    expect(readFeedIds(qc)).toEqual(["p-new-1", "p-1"]);
  });

  it("creates page 0 when the feed was never fetched", () => {
    const qc = createQueryClient();

    addCreatedPost(qc, newPost);

    expect(getPostData(qc, "p-new-1")).toEqual(newPost);
    expect(readFeedIds(qc)).toEqual(["p-new-1"]);
  });
});

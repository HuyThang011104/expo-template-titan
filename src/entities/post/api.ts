/**
 * Post remote API.
 *
 * - Backend video/content/feed calls unwrap the gateway envelope once.
 * - Calls `client`, validates via `parsePost`, returns `Post | null`.
 * - No caching here; only `cache.ts` writes the cache.
 */

import { client, endpoints, unwrapData } from "@/shared/api";
import { logger } from "@/shared/observability/logger";

import type { Post } from "./model";
import { parsePost, type CreateVideoPostInput } from "./schema";

export type FetchOptions = {
  fetchImpl?: typeof fetch;
};

export type CreateVideoPostOptions = FetchOptions & {
  /** Same key for every retry of the same draft (`draft.clientPostId`). */
  idempotencyKey: string;
  timeoutMs?: number;
  signal?: AbortSignal;
};

function parsePostId(payload: unknown): string | null {
  const data = unwrapData<{ postId?: unknown }>(payload);
  return typeof data?.postId === "string" && data.postId.length > 0
    ? data.postId
    : null;
}

/** GET `/api/content/posts/:id` → `Post | null`. */
export async function fetchPost(id: string, opts: FetchOptions = {}): Promise<Post | null> {
  const payload = await client.get<unknown>(endpoints.contentPost(id), {
    fetchImpl: opts.fetchImpl,
  });
  const data = unwrapData<unknown>(payload);
  if (data === null) {
    logger.warn("[post] invalid post envelope", { postId: id });
    return null;
  }
  return parsePost(data);
}

/**
 * POST `/posts/:id/like` with `{ liked }`; `null` on invalid schema.
 */
export async function likePostRemote(
  id: string,
  liked: boolean,
  opts: FetchOptions = {},
): Promise<Post | null> {
  const data = await client.post<unknown>(
    `/posts/${encodeURIComponent(id)}/like`,
    { liked },
    { fetchImpl: opts.fetchImpl },
  );
  return parsePost(data);
}

/**
 * POST `/api/content/posts` with `{ body, mediaIds }` → hydrate the new post.
 * Throws on transport/HTTP errors (callers decide retry vs outbox);
 * `null` only means the server payload failed schema validation.
 */
export async function createPostRemote(
  body: string,
  mediaIds: string[],
  opts: FetchOptions = {},
): Promise<Post | null> {
  const payload = await client.post<unknown>(
    endpoints.createContentPost(),
    { content: body, mediaIds },
    { fetchImpl: opts.fetchImpl },
  );
  const postId = parsePostId(payload);
  if (!postId) {
    logger.warn("[post] invalid create-post response");
    return null;
  }
  return fetchPost(postId, opts);
}

/**
 * POST `/api/content/posts` for a video post (P2 rewrites orchestration).
 * P0 only aligns the path + `{ postId }` hydration.
 */
export async function createVideoPostRemote(
  input: CreateVideoPostInput,
  opts: CreateVideoPostOptions,
): Promise<Post | null> {
  const payload = await client.post<unknown>(
    endpoints.createContentPost(),
    {
      body: input.body,
      mediaIds: [input.videoMediaId],
      video: {
        durationMs: input.durationMs,
        width: input.width,
        height: input.height,
        coverMediaId: input.coverMediaId,
        hasAudio: input.hasAudio,
      },
    },
    {
      fetchImpl: opts.fetchImpl,
      timeoutMs: opts.timeoutMs ?? 30_000,
      signal: opts.signal,
      headers: { "Idempotency-Key": opts.idempotencyKey },
    },
  );
  const postId = parsePostId(payload);
  if (!postId) {
    logger.warn("[post] invalid create-video-post response");
    return null;
  }
  return fetchPost(postId, opts);
}

/**
 * POST `/api/content/posts` with the backend create contract (P2 publish).
 */
export type CreateContentPostRequest = {
  ownerType: "USER";
  ownerId: string;
  visibilityScope: "PUBLIC";
  visibilityRefId: null;
  content: string | null;
  mediaIds: string[];
  coverMediaId?: string;
  clientRequestId?: string;
  poll: null;
  publishImmediately: true;
};

export async function createContentPostRemote(
  request: CreateContentPostRequest,
  opts: FetchOptions & {
    timeoutMs?: number;
    signal?: AbortSignal;
  } = {},
): Promise<Post | null> {
  const payload = await client.post<unknown>(endpoints.createContentPost(), request, {
    fetchImpl: opts.fetchImpl,
    timeoutMs: opts.timeoutMs ?? 30_000,
    signal: opts.signal,
  });
  const postId = parsePostId(payload);
  if (!postId) {
    logger.warn("[post] invalid create-content-post response");
    return null;
  }
  return fetchPost(postId, opts);
}

/**
 * PATCH `/posts/:id` with `{ body }` (text-only; media stays untouched) → `Post | null`.
 * Throws on transport/HTTP errors (403 = not the owner); `null` only means
 * the server payload failed schema validation.
 */
export async function updatePostRemote(
  id: string,
  body: string,
  opts: FetchOptions = {},
): Promise<Post | null> {
  const data = await client.patch<unknown>(
    endpoints.post(id),
    { body },
    { fetchImpl: opts.fetchImpl },
  );
  return parsePost(data);
}

/**
 * DELETE `/posts/:id` → `true` on `{ ok: true }`.
 * Throws on transport/HTTP errors (403 = not the owner).
 */
export async function deletePostRemote(id: string, opts: FetchOptions = {}): Promise<boolean> {
  const data = await client.del<unknown>(endpoints.post(id), {
    fetchImpl: opts.fetchImpl,
  });
  return (
    data !== null &&
    typeof data === "object" &&
    (data as Record<string, unknown>)["ok"] === true
  );
}

export type UserPostsPage = {
  items: Post[];
  nextCursor: string | null;
};

/**
 * GET `/users/:id/posts?cursor=` → parsed posts (no author wrapper).
 * `null` only when the page shape itself is invalid; individual bad
 * items are skipped (same rule as the home feed).
 */
export async function fetchUserPostsRemote(
  userId: string,
  cursor: string | null,
  opts: FetchOptions = {},
): Promise<UserPostsPage | null> {
  const data: unknown = await client.get<unknown>(endpoints.userPosts(userId, cursor), {
    fetchImpl: opts.fetchImpl,
  });
  if (
    data === null ||
    typeof data !== "object" ||
    !("items" in data) ||
    !Array.isArray((data as { items: unknown }).items)
  ) {
    logger.warn("[post] invalid user-posts page shape", { userId, cursor });
    return null;
  }
  const raw = data as { items: unknown[]; nextCursor?: unknown };
  const items: Post[] = [];
  for (const item of raw.items) {
    const parsed = parsePost(item);
    if (parsed) items.push(parsed);
  }
  return {
    items,
    nextCursor: typeof raw.nextCursor === "string" ? raw.nextCursor : null,
  };
}

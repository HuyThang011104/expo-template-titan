/**
 * Post zod schema.
 *
 * Parse failure → `logger.warn` + `null`, no throw.
 */

import { z } from "zod";

import { logger } from "@/shared/observability/logger";

import type { FeedWireItem, Post } from "./model";
import { postVideoSchema } from "./video";

const mediaSchema = z.object({
  kind: z.enum(["image", "video"]),
  url: z.string().url(),
});

export const postSchema = z.object({
  id: z.string().min(1),
  authorId: z.string().min(1),
  body: z.string(),
  media: z.array(mediaSchema),
  // Optional for posts created before video metadata shipped.
  video: postVideoSchema.nullish(),
  likeCount: z.number().int().nonnegative(),
  likedByMe: z.boolean(),
  createdAt: z.string().datetime({ offset: true }),
});

export type PostDTO = z.infer<typeof postSchema>;

function extractId(data: unknown): string | undefined {
  if (data !== null && typeof data === "object" && "id" in data) {
    const id = (data as { id: unknown }).id;
    return typeof id === "string" ? id : undefined;
  }
  return undefined;
}

/** Parse `unknown` → `Post | null`. */
export function parsePost(data: unknown): Post | null {
  const result = postSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", {
    entity: "post",
    id: extractId(data),
  });
  return null;
}

const feedWireItemSchema = z.object({
  post: postSchema,
  // Duplicates the User shape on purpose; kept local to respect the boundary.
  author: z.object({
    id: z.string().min(1),
    handle: z.string().min(1),
    displayName: z.string().min(1),
    avatarUrl: z.string().url().nullable(),
  }),
});

/**
 * Parse wire `{ post, author }` → `FeedWireItem | null`.
 */
export function parseFeedWireItem(data: unknown): FeedWireItem | null {
  const shaped = feedWireItemSchema.safeParse(data);
  if (!shaped.success) {
    logger.warn("[entity] schema parse failed", { entity: "feed-item" });
    return null;
  }
  return shaped.data;
}

export const createPostInputSchema = z
  .object({
    body: z.string().trim().max(280),
    mediaIds: z.array(z.string().min(1)).max(4),
  })
  .refine((input) => input.body.length > 0 || input.mediaIds.length > 0, {
    message: "A post needs text or media.",
  });

export type CreatePostInput = z.infer<typeof createPostInputSchema>;

/** Parse composer input → trimmed `CreatePostInput | null` (no throw). */
export function parseCreatePostInput(data: unknown): CreatePostInput | null {
  const result = createPostInputSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", { entity: "post-create-input" });
  return null;
}

/**
 * Video publish input (spec §12.2). Kept separate from `createPostInputSchema`
 * so the photo/text composer keeps its exact contract.
 */
export const createVideoPostInputSchema = z.object({
  body: z.string().trim().max(280),
  videoMediaId: z.string().min(1),
  coverMediaId: z.string().min(1),
  durationMs: z.number().int().min(1_000).max(60_000),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  hasAudio: z.boolean(),
});

export type CreateVideoPostInput = z.infer<typeof createVideoPostInputSchema>;

/** Parse video publish input → trimmed `CreateVideoPostInput | null`. */
export function parseCreateVideoPostInput(data: unknown): CreateVideoPostInput | null {
  const result = createVideoPostInputSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", { entity: "video-post-create-input" });
  return null;
}

export const updatePostInputSchema = z.object({
  body: z.string().trim().min(1).max(280),
});

export type UpdatePostInput = z.infer<typeof updatePostInputSchema>;

/** Parse edit input → trimmed `UpdatePostInput | null` (media stays untouched). */
export function parseUpdatePostInput(data: unknown): UpdatePostInput | null {
  const result = updatePostInputSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", { entity: "post-update-input" });
  return null;
}

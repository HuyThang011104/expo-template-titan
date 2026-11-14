/**
 * Post zod schema.
 *
 * Parses `PostResponseDto` (backend feed/detail) and keeps the legacy social
 * wire shape working for the non-video surfaces still on the old contract.
 * Parse failure → `logger.warn` + `null`, no throw.
 */

import { z } from "zod";

import { logger } from "@/shared/observability/logger";

import type {
  Post,
  PostAuthor,
  PostMedia,
  PostVisibilityScope,
} from "./model";
import type {
  ImageDisplayUrl,
  MediaStatus,
  MediaVisibility,
  VideoDisplayUrl,
} from "./video";

const mediaStatusSchema = z.enum([
  "PENDING",
  "PROCESSING",
  "READY",
  "FAILED",
  "SOFT_DELETED",
]);

const mediaVisibilitySchema = z.enum(["PUBLIC", "RESTRICTED"]);

const visibilityScopeSchema = z.enum([
  "PUBLIC",
  "SCHOOL",
  "FACULTY",
  "MAJOR",
  "COHORT",
  "CLASS",
]);

export const mediaDisplayUrlSchema = z.union([
  z.object({
    kind: z.literal("image-public"),
    mediaId: z.string().min(1),
    visibility: z.literal("PUBLIC"),
    basePath: z.string(),
    thumbnail: z.string(),
    original: z.string(),
  }),
  z.object({
    kind: z.literal("image-restricted"),
    mediaId: z.string().min(1),
    visibility: z.literal("RESTRICTED"),
    url: z.string(),
    expiresAt: z.string().datetime({ offset: true }),
  }),
  z.object({
    kind: z.literal("video-public"),
    mediaId: z.string().min(1),
    visibility: z.literal("PUBLIC"),
    playbackUrl: z.string(),
    thumbnailUrl: z.string(),
  }),
  z.object({
    kind: z.literal("video-restricted"),
    mediaId: z.string().min(1),
    visibility: z.literal("RESTRICTED"),
    playbackUrl: z.string(),
    thumbnailUrl: z.string(),
    expiresAt: z.string().datetime({ offset: true }),
  }),
]);

const legacyMediaSchema = z.object({
  kind: z.enum(["image", "video"]),
  url: z.string().url(),
});

const backendMediaSchema = z.object({
  mediaId: z.string().min(1),
  displayOrder: z.number().int().optional(),
  status: mediaStatusSchema.nullable().optional(),
  visibility: mediaVisibilitySchema.nullable().optional(),
  displayUrl: mediaDisplayUrlSchema.nullable().optional(),
});

const wireMediaSchema = z.union([backendMediaSchema, legacyMediaSchema]);

const postWireSchema = z
  .object({
    id: z.string().min(1),
    // Backend PostResponseDto
    actorId: z.string().min(1).optional(),
    content: z.string().nullable().optional(),
    reactionCount: z.number().int().nonnegative().optional(),
    visibilityScope: visibilityScopeSchema.optional(),
    // Legacy social wire
    authorId: z.string().min(1).optional(),
    body: z.string().optional(),
    likeCount: z.number().int().nonnegative().optional(),
    likedByMe: z.boolean().optional(),
    // Shared
    media: z.array(wireMediaSchema),
    createdAt: z.string().datetime({ offset: true }),
  })
  .refine((value) => Boolean(value.actorId ?? value.authorId), {
    message: "Post needs actorId or authorId",
  });

type WireMedia = z.infer<typeof wireMediaSchema>;

function isLegacyMedia(
  media: WireMedia,
): media is z.infer<typeof legacyMediaSchema> {
  return !("mediaId" in media);
}

function mapLegacyMedia(
  media: z.infer<typeof legacyMediaSchema>,
): PostMedia {
  const mediaId = `legacy-${media.url}`;
  if (media.kind === "image") {
    return {
      kind: "image",
      mediaId,
      displayUrl: null,
      status: "READY",
      visibility: "PUBLIC",
      url: media.url,
    };
  }
  return {
    kind: "video",
    mediaId,
    displayUrl: null,
    status: "READY",
    visibility: "PUBLIC",
    playbackUrl: media.url,
    thumbnailUrl: null,
    expiresAt: null,
  };
}

function mapBackendMedia(
  media: z.infer<typeof backendMediaSchema>,
): PostMedia {
  const displayUrl = (media.displayUrl ?? null) as
    | ImageDisplayUrl
    | VideoDisplayUrl
    | null;
  const kind: "image" | "video" = displayUrl?.kind.startsWith("image")
    ? "image"
    : "video";
  const status: MediaStatus | null = media.status ?? (displayUrl ? "READY" : null);
  const visibility: MediaVisibility | null =
    media.visibility ?? displayUrl?.visibility ?? null;

  if (kind === "image") {
    const imageUrl =
      displayUrl?.kind === "image-public"
        ? displayUrl.thumbnail
        : displayUrl?.kind === "image-restricted"
          ? displayUrl.url
          : null;
    return {
      kind,
      mediaId: media.mediaId,
      displayUrl: displayUrl as ImageDisplayUrl | null,
      status,
      visibility,
      url: imageUrl,
    };
  }

  const videoUrl =
    displayUrl?.kind === "video-public" || displayUrl?.kind === "video-restricted"
      ? displayUrl
      : null;
  return {
    kind,
    mediaId: media.mediaId,
    displayUrl: videoUrl,
    status,
    visibility,
    playbackUrl: videoUrl?.playbackUrl ?? null,
    thumbnailUrl: videoUrl?.thumbnailUrl ?? null,
    expiresAt: videoUrl?.kind === "video-restricted" ? videoUrl.expiresAt : null,
  };
}

function mapWireMedia(media: WireMedia): PostMedia {
  return isLegacyMedia(media) ? mapLegacyMedia(media) : mapBackendMedia(media);
}

function extractId(data: unknown): string | undefined {
  if (data !== null && typeof data === "object" && "id" in data) {
    const id = (data as { id: unknown }).id;
    return typeof id === "string" ? id : undefined;
  }
  return undefined;
}

/** Parse `unknown` → `Post | null`. */
export function parsePost(data: unknown): Post | null {
  const result = postWireSchema.safeParse(data);
  if (!result.success) {
    logger.warn("[entity] schema parse failed", {
      entity: "post",
      id: extractId(data),
    });
    return null;
  }
  const wire = result.data;
  const authorId = wire.actorId ?? wire.authorId;
  if (!authorId) return null;
  return {
    id: wire.id,
    authorId,
    body: wire.content ?? wire.body ?? "",
    media: wire.media.map(mapWireMedia),
    likeCount: wire.reactionCount ?? wire.likeCount ?? 0,
    likedByMe: wire.likedByMe ?? false,
    visibilityScope: (wire.visibilityScope ?? "PUBLIC") as PostVisibilityScope,
    createdAt: wire.createdAt,
  };
}

const postAuthorSchema = z.object({
  id: z.string().min(1),
  handle: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.string().url().nullable(),
});

/** Parse `unknown` → `PostAuthor | null` (structural, never imports users). */
export function parsePostAuthor(data: unknown): PostAuthor | null {
  const result = postAuthorSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", {
    entity: "post-author",
    id: extractId(data),
  });
  return null;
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
 * Backend video create-post contract (P4): exactly one media, optional user
 * cover. Strict so forbidden fields (`schoolId`, `body`, `video`, …) fail
 * locally instead of reaching the server.
 */
export const createContentPostRequestSchema = z
  .object({
    ownerType: z.literal("USER"),
    ownerId: z.string().min(1),
    visibilityScope: z.literal("PUBLIC"),
    visibilityRefId: z.null(),
    content: z.string().trim().max(280).nullable(),
    mediaIds: z.array(z.string().min(1)).min(1).max(1),
    coverMediaId: z.string().min(1).optional(),
    clientRequestId: z.string().min(1),
    poll: z.null(),
    publishImmediately: z.literal(true),
  })
  .strict();

export type CreateContentPostRequest = z.infer<typeof createContentPostRequestSchema>;

/** Parse create-post request → validated request or `null` (no throw). */
export function parseCreateContentPostRequest(data: unknown): CreateContentPostRequest | null {
  const result = createContentPostRequestSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", { entity: "content-post-create-input" });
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

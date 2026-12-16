/**
 * Post model — plain types.
 *
 * Mirrors `PostResponseDto` after parsing: `content → body`,
 * `actorId → authorId`, `reactionCount → likeCount`, and `media[]` keeps the
 * nullable backend display URL plus status/visibility.
 */

import type {
  ImageDisplayUrl,
  MediaStatus,
  MediaVisibility,
  VideoDisplayUrl,
} from "./video";

export type PostId = string;

export type PostMediaKind = "image" | "video";

export type PostVisibilityScope =
  | "PUBLIC"
  | "SCHOOL"
  | "FACULTY"
  | "MAJOR"
  | "COHORT"
  | "CLASS";

export type PostMedia =
  | {
      kind: "image";
      mediaId: string;
      displayUrl: ImageDisplayUrl | null;
      status: MediaStatus | null;
      visibility: MediaVisibility | null;
      /** Derived from `displayUrl` so existing image UI keeps rendering. */
      url: string | null;
    }
  | {
      kind: "video";
      mediaId: string;
      displayUrl: VideoDisplayUrl | null;
      status: MediaStatus | null;
      visibility: MediaVisibility | null;
      playbackUrl: string | null;
      thumbnailUrl: string | null;
      expiresAt: string | null;
    };

export type Post = {
  id: PostId;
  /** = `PostResponseDto.actorId` (kept local to respect the boundary). */
  authorId: string;
  body: string;
  media: PostMedia[];
  likeCount: number;
  likedByMe: boolean;
  visibilityScope: PostVisibilityScope;
  /** ISO datetime string. */
  createdAt: string;
};

/** Structural author snapshot; the post entity never imports `entities/user`. */
export type PostAuthor = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
};

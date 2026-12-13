/**
 * Backend media display types for posts.
 *
 * `PostResponseDto.media[]` carries a nullable `displayUrl` union; PROCESSING
 * and FAILED assets have no URL. The product is vertical video, so every
 * backend video renders 9:16 regardless of source dimensions.
 */

export type MediaStatus =
  | "PENDING"
  | "PROCESSING"
  | "READY"
  | "FAILED"
  | "SOFT_DELETED";

export type MediaVisibility = "PUBLIC" | "RESTRICTED";

export type VideoDisplayUrl =
  | {
      kind: "video-public";
      mediaId: string;
      visibility: "PUBLIC";
      playbackUrl: string;
      thumbnailUrl: string;
    }
  | {
      kind: "video-restricted";
      mediaId: string;
      visibility: "RESTRICTED";
      playbackUrl: string;
      thumbnailUrl: string;
      expiresAt: string;
    };

export type ImageDisplayUrl =
  | {
      kind: "image-public";
      mediaId: string;
      visibility: "PUBLIC";
      basePath: string;
      thumbnail: string;
      original: string;
    }
  | {
      kind: "image-restricted";
      mediaId: string;
      visibility: "RESTRICTED";
      url: string;
      expiresAt: string;
    };

/** Backend videos always render as a 9:16 frame (P7). */
export const VIDEO_ASPECT_RATIO = 9 / 16;

/**
 * Feed single-video frame (VF1).
 * Social feed scrolling never uses full 9:16 (too tall, breaks viewability).
 * Feed uses 4:5 capped like single images (`SINGLE_ASPECT_RATIO` in
 * `MediaGrid`); 9:16 stays for fullscreen viewer/detail only.
 */
export const FEED_VIDEO_ASPECT_RATIO = 4 / 5;
export const FEED_VIDEO_MAX_HEIGHT = 520;

/** Legacy image/text media keeps the old 16:9 frame. */
export const LEGACY_POST_ASPECT_RATIO = 16 / 9;

type VideoPosterSource = {
  kind: string;
  thumbnailUrl?: string | null;
};

/**
 * Signed RESTRICTED playback expires; PUBLIC playback never expires. Only the
 * restricted branch carries `expiresAt`, so anything else is always playable.
 */
export function isVideoPlaybackExpired(
  media: { kind: string; displayUrl?: unknown } | null | undefined,
  now: number = Date.now(),
  skewMs = 5 * 60_000,
): boolean {
  if (!media || media.kind !== "video") return false;
  const displayUrl = media.displayUrl as
    | { kind?: unknown; expiresAt?: unknown } | null
    | undefined;
  if (!displayUrl || displayUrl.kind !== "video-restricted") return false;
  const expiresAt =
    typeof displayUrl.expiresAt === "string"
      ? Date.parse(displayUrl.expiresAt)
      : Number.NaN;
  return Number.isFinite(expiresAt) && expiresAt <= now + skewMs;
}

export function postVideoAspectRatio(media?: { kind: string } | null): number {
  return media?.kind === "video" ? VIDEO_ASPECT_RATIO : LEGACY_POST_ASPECT_RATIO;
}

export function postVideoPosterUrl(
  media?: VideoPosterSource | null,
): string | null {
  return media?.kind === "video" ? (media.thumbnailUrl ?? null) : null;
}

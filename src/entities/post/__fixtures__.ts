/**
 * Minimal Post fixtures (backend-shaped domain).
 *
 * - Three text/image posts; one pre-liked.
 * - Video fixtures cover PUBLIC READY, RESTRICTED READY, PROCESSING, FAILED.
 * - Includes `post-fail` for rollback tests; not exported via `index.ts`.
 */

import type { Post, PostMedia } from "./model";

const imageMedia: PostMedia = {
  kind: "image",
  mediaId: "m-p1",
  displayUrl: {
    kind: "image-public",
    mediaId: "m-p1",
    visibility: "PUBLIC",
    basePath: "https://cdn.example/media/m-p1",
    thumbnail: "https://picsum.photos/seed/p1/400/500",
    original: "https://picsum.photos/seed/p1/800/600",
  },
  status: "READY",
  visibility: "PUBLIC",
  url: "https://picsum.photos/seed/p1/400/500",
};

export const mockPost1: Post = {
  id: "p-1",
  authorId: "u-1",
  body: "Good morning ☀️",
  media: [imageMedia],
  likeCount: 38,
  likedByMe: false,
  visibilityScope: "PUBLIC",
  createdAt: "2026-09-09T10:00:00.000Z",
};

export const mockPost2: Post = {
  id: "p-2",
  authorId: "u-2",
  body: "Pre-liked post for unlike-state tests.",
  media: [],
  likeCount: 1400,
  likedByMe: true,
  visibilityScope: "PUBLIC",
  createdAt: "2026-09-08T08:30:00.000Z",
};

/** Mock API returns 500 for this id → rollback test. */
export const mockFailPost: Post = {
  id: "post-fail",
  authorId: "u-1",
  body: "Mock API always fails for this post to verify rollback.",
  media: [],
  likeCount: 5,
  likedByMe: false,
  visibilityScope: "PUBLIC",
  createdAt: "2026-09-07T12:00:00.000Z",
};

/** READY PUBLIC vertical video with HLS playback. */
export const mockVideoPost: Post = {
  id: "p-video",
  authorId: "u-1",
  body: "Vertical video post.",
  media: [
    {
      kind: "video",
      mediaId: "m-video",
      displayUrl: {
        kind: "video-public",
        mediaId: "m-video",
        visibility: "PUBLIC",
        playbackUrl: "https://cdn.example/media/m-video/playlist.m3u8",
        thumbnailUrl: "https://picsum.photos/seed/p-video/540/960",
      },
      status: "READY",
      visibility: "PUBLIC",
      playbackUrl: "https://cdn.example/media/m-video/playlist.m3u8",
      thumbnailUrl: "https://picsum.photos/seed/p-video/540/960",
      expiresAt: null,
    },
  ],
  likeCount: 12,
  likedByMe: false,
  visibilityScope: "PUBLIC",
  createdAt: "2026-09-09T09:00:00.000Z",
};

/** READY RESTRICTED signed video (expires +6h from the fixture clock). */
export const mockRestrictedVideoPost: Post = {
  ...mockVideoPost,
  id: "p-video-restricted",
  media: [
    {
      kind: "video",
      mediaId: "m-video-restricted",
      displayUrl: {
        kind: "video-restricted",
        mediaId: "m-video-restricted",
        visibility: "RESTRICTED",
        playbackUrl: "https://cdn.example/media/m-video-restricted/playlist.m3u8?token=abc",
        thumbnailUrl: "https://picsum.photos/seed/p-video-restricted/540/960",
        expiresAt: "2026-09-09T15:00:00.000Z",
      },
      status: "READY",
      visibility: "RESTRICTED",
      playbackUrl:
        "https://cdn.example/media/m-video-restricted/playlist.m3u8?token=abc",
      thumbnailUrl: "https://picsum.photos/seed/p-video-restricted/540/960",
      expiresAt: "2026-09-09T15:00:00.000Z",
    },
  ],
  createdAt: "2026-09-09T09:30:00.000Z",
};

/** PROCESSING video: no display URL yet. */
export const mockProcessingVideoPost: Post = {
  id: "p-video-processing",
  authorId: "u-1",
  body: "Processing video post.",
  media: [
    {
      kind: "video",
      mediaId: "m-video-processing",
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
  createdAt: "2026-09-09T09:45:00.000Z",
};

/** FAILED video: no display URL, terminal state. */
export const mockFailedVideoPost: Post = {
  ...mockProcessingVideoPost,
  id: "p-video-failed",
  body: "Failed video post.",
  media: [
    {
      kind: "video",
      mediaId: "m-video-failed",
      displayUrl: null,
      status: "FAILED",
      visibility: null,
      playbackUrl: null,
      thumbnailUrl: null,
      expiresAt: null,
    },
  ],
  createdAt: "2026-09-09T09:50:00.000Z",
};

export const mockPosts: Post[] = [
  mockPost1,
  mockPost2,
  mockVideoPost,
  mockRestrictedVideoPost,
  mockProcessingVideoPost,
  mockFailedVideoPost,
  mockFailPost,
];

/**
 * R0 reels fixtures (TBD-backend): vertical READY clips for the pager mock.
 * - `reel-1`: PUBLIC READY (HLS public).
 * - `reel-2`: RESTRICTED READY, signed URL expires +6h from the fixture clock.
 * - `reel-3`: PROCESSING (server filters; client must skip if leaked).
 */
export const mockReelsPublicPost: Post = {
  ...mockVideoPost,
  id: "reel-1",
  body: "Reels public clip.",
  createdAt: "2026-09-09T09:00:00.000Z",
};

export const mockReelsRestrictedPost: Post = {
  ...mockRestrictedVideoPost,
  id: "reel-2",
  body: "Reels restricted clip.",
  createdAt: "2026-09-09T09:10:00.000Z",
};

export const mockReelsProcessingPost: Post = {
  ...mockProcessingVideoPost,
  id: "reel-3",
  body: "Reels processing clip.",
  createdAt: "2026-09-09T09:20:00.000Z",
};

export const mockReelsPosts: Post[] = [
  mockReelsPublicPost,
  mockReelsRestrictedPost,
  mockReelsProcessingPost,
];

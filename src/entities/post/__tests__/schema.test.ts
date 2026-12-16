/**
 * Tests for `entities/post/schema`.
 *
 * - `PostResponseDto` mapping (content/actorId/reactionCount/displayUrl).
 * - Public/restricted/processing/failed media states.
 * - Legacy social posts still parse for the non-video surfaces.
 */

import { mockPost1, mockVideoPost } from "../__fixtures__";
import { parsePost, parsePostAuthor } from "../schema";

const PUBLIC_IMAGE = {
  id: "11111111-1111-4111-8111-111111111111",
  actorId: "22222222-2222-4222-8222-222222222222",
  ownerType: "USER",
  ownerId: "22222222-2222-4222-8222-222222222222",
  schoolId: "33333333-3333-4333-8333-333333333333",
  content: "  backend post  ",
  media: [
    {
      mediaId: "44444444-4444-4444-8444-444444444444",
      displayOrder: 0,
      status: "READY",
      visibility: "PUBLIC",
      displayUrl: {
        kind: "image-public",
        mediaId: "44444444-4444-4444-8444-444444444444",
        visibility: "PUBLIC",
        basePath: "https://cdn.example/m/444",
        thumbnail: "https://cdn.example/m/444/thumb.jpg",
        original: "https://cdn.example/m/444/original.jpg",
      },
    },
  ],
  visibilityScope: "PUBLIC",
  visibilityRefId: null,
  status: "PUBLISHED",
  poll: null,
  pinnedAt: null,
  commentCount: 0,
  reactionCount: 7,
  hiddenReason: null,
  hiddenAt: null,
  publishedAt: "2026-09-09T10:00:00.000Z",
  createdAt: "2026-09-09T10:00:00.000Z",
  updatedAt: "2026-09-09T10:00:00.000Z",
};

describe("parsePost (PostResponseDto)", () => {
  it("maps content/actorId/reactionCount and derives the image url", () => {
    const post = parsePost(PUBLIC_IMAGE);
    expect(post).not.toBeNull();
    expect(post?.authorId).toBe(PUBLIC_IMAGE.actorId);
    expect(post?.body).toBe("  backend post  ");
    expect(post?.likeCount).toBe(7);
    expect(post?.likedByMe).toBe(false);
    expect(post?.visibilityScope).toBe("PUBLIC");
    expect(post?.media[0]).toMatchObject({
      kind: "image",
      status: "READY",
      visibility: "PUBLIC",
      url: "https://cdn.example/m/444/thumb.jpg",
    });
  });

  it("parses the PUBLIC READY video fixture", () => {
    const video = parsePost(mockVideoPost)?.media[0];
    expect(video).toMatchObject({
      kind: "video",
      status: "READY",
      visibility: "PUBLIC",
      playbackUrl: "https://cdn.example/media/m-video/playlist.m3u8",
      thumbnailUrl: "https://picsum.photos/seed/p-video/540/960",
      expiresAt: null,
    });
  });

  it("parses RESTRICTED READY with expiresAt", () => {
    const wire = {
      ...PUBLIC_IMAGE,
      media: [
        {
          mediaId: "44444444-4444-4444-8444-444444444444",
          displayOrder: 0,
          status: "READY",
          visibility: "RESTRICTED",
          displayUrl: {
            kind: "video-restricted",
            mediaId: "44444444-4444-4444-8444-444444444444",
            visibility: "RESTRICTED",
            playbackUrl: "https://cdn.example/v.m3u8?token=x",
            thumbnailUrl: "https://cdn.example/v/thumb.jpg",
            expiresAt: "2026-09-09T16:00:00.000Z",
          },
        },
      ],
    };
    const media = parsePost(wire)?.media[0];
    expect(media).toMatchObject({
      kind: "video",
      status: "READY",
      visibility: "RESTRICTED",
      expiresAt: "2026-09-09T16:00:00.000Z",
    });
  });

  it("parses PROCESSING and FAILED with a null displayUrl", () => {
    for (const status of ["PROCESSING", "FAILED"] as const) {
      const wire = {
        ...PUBLIC_IMAGE,
        media: [
          {
            mediaId: "44444444-4444-4444-8444-444444444444",
            displayOrder: 0,
            status,
            visibility: null,
            displayUrl: null,
          },
        ],
      };
      const media = parsePost(wire)?.media[0];
      expect(media).toMatchObject({
        kind: "video",
        status,
        visibility: null,
        displayUrl: null,
        playbackUrl: null,
      });
    }
  });

  it("accepts a post with media null outage fields", () => {
    const wire = {
      ...PUBLIC_IMAGE,
      media: [
        {
          mediaId: "44444444-4444-4444-8444-444444444444",
          displayOrder: 0,
        },
      ],
    };
    expect(parsePost(wire)?.media[0]).toMatchObject({
      kind: "video",
      status: null,
      visibility: null,
      displayUrl: null,
    });
  });

  it("returns null for negative reactionCount (no throw)", () => {
    expect(parsePost({ ...PUBLIC_IMAGE, reactionCount: -1 })).toBeNull();
  });

  it("returns null for unknown displayUrl kind (no throw)", () => {
    expect(
      parsePost({
        ...PUBLIC_IMAGE,
        media: [
          {
            mediaId: "44444444-4444-4444-8444-444444444444",
            displayOrder: 0,
            displayUrl: { kind: "audio-public" },
          },
        ],
      }),
    ).toBeNull();
  });

  it("returns null when actorId/authorId is missing (no throw)", () => {
    const { actorId: _omitted, ...withoutAuthor } = PUBLIC_IMAGE;
    expect(parsePost(withoutAuthor)).toBeNull();
  });
});

describe("parsePost legacy compatibility", () => {
  it("accepts a valid legacy post fixture", () => {
    expect(parsePost(mockPost1)).toEqual(mockPost1);
  });

  it("returns null for non-array media", () => {
    expect(parsePost({ ...mockPost1, media: null })).toBeNull();
  });
});

describe("parsePostAuthor", () => {
  it("accepts a structural author snapshot", () => {
    expect(
      parsePostAuthor({
        id: "u-1",
        handle: "ava",
        displayName: "Ava Stone",
        avatarUrl: null,
      }),
    ).toEqual({
      id: "u-1",
      handle: "ava",
      displayName: "Ava Stone",
      avatarUrl: null,
    });
  });

  it("returns null when the shape is incomplete", () => {
    expect(parsePostAuthor({ id: "u-9" })).toBeNull();
  });
});

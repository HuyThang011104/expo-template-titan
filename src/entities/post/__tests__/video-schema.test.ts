/**
 * VC1.7 post video schema + metadata helpers.
 *
 * Old posts omit `video`; new posts carry 9:16 metadata. Both must parse.
 */

import { mockPost1, mockVideoPost } from "../__fixtures__";
import { parsePost } from "../schema";
import {
  LEGACY_POST_ASPECT_RATIO,
  postVideoAspectRatio,
  postVideoPosterUrl,
  postVideoSchema,
  type PostVideo,
} from "../video";

const VALID_VIDEO: PostVideo = {
  durationMs: 30_000,
  width: 1080,
  height: 1920,
  thumbnailUrl: "https://picsum.photos/seed/p-video/540/960",
  hasAudio: true,
};

describe("postVideoSchema", () => {
  it("accepts valid metadata", () => {
    expect(postVideoSchema.safeParse(VALID_VIDEO).success).toBe(true);
  });

  it("rejects invalid duration, dimensions, URL, or audio flag", () => {
    expect(
      postVideoSchema.safeParse({ ...VALID_VIDEO, durationMs: -1 }).success,
    ).toBe(false);
    expect(postVideoSchema.safeParse({ ...VALID_VIDEO, width: 0 }).success).toBe(
      false,
    );
    expect(postVideoSchema.safeParse({ ...VALID_VIDEO, height: -2 }).success).toBe(
      false,
    );
    expect(
      postVideoSchema.safeParse({ ...VALID_VIDEO, thumbnailUrl: "not-a-url" })
        .success,
    ).toBe(false);
    expect(
      postVideoSchema.safeParse({ ...VALID_VIDEO, hasAudio: "yes" }).success,
    ).toBe(false);
  });
});

describe("parsePost video compatibility", () => {
  it("parses an old post without video metadata", () => {
    const parsed = parsePost(mockPost1);
    expect(parsed).not.toBeNull();
    expect(parsed?.video ?? null).toBeNull();
  });

  it("parses a new post with video metadata", () => {
    expect(parsePost(mockVideoPost)?.video).toEqual(mockVideoPost.video);
  });

  it("accepts an explicit null video", () => {
    const parsed = parsePost({ ...mockPost1, video: null });
    expect(parsed).not.toBeNull();
    expect(parsed?.video ?? null).toBeNull();
  });

  it("rejects invalid video metadata without throwing", () => {
    expect(
      parsePost({ ...mockVideoPost, video: { ...VALID_VIDEO, width: 0 } }),
    ).toBeNull();
  });
});

describe("post video helpers", () => {
  it("uses width / height for new video posts", () => {
    expect(postVideoAspectRatio(mockVideoPost.video)).toBeCloseTo(1080 / 1920);
    expect(postVideoPosterUrl(mockVideoPost.video)).toBe(
      mockVideoPost.video?.thumbnailUrl,
    );
  });

  it("falls back to 16:9 and no poster without metadata", () => {
    expect(postVideoAspectRatio(undefined)).toBe(LEGACY_POST_ASPECT_RATIO);
    expect(postVideoAspectRatio(null)).toBe(LEGACY_POST_ASPECT_RATIO);
    expect(
      postVideoAspectRatio({
        durationMs: 0,
        width: 0,
        height: 1920,
        thumbnailUrl: "https://example.com/a.jpg",
        hasAudio: false,
      }),
    ).toBe(LEGACY_POST_ASPECT_RATIO);
    expect(postVideoPosterUrl(null)).toBeNull();
    expect(postVideoPosterUrl(undefined)).toBeNull();
  });
});

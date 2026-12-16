/**
 * Post display-media helpers (P7): backend videos are always 9:16.
 */

import {
  mockPost1,
  mockProcessingVideoPost,
  mockVideoPost,
} from "../__fixtures__";
import { parsePost } from "../schema";
import {
  LEGACY_POST_ASPECT_RATIO,
  VIDEO_ASPECT_RATIO,
  postVideoAspectRatio,
  postVideoPosterUrl,
} from "../video";

describe("post video helpers", () => {
  it("returns 9:16 for backend videos", () => {
    expect(postVideoAspectRatio(mockVideoPost.media[0])).toBe(VIDEO_ASPECT_RATIO);
    expect(postVideoAspectRatio(mockProcessingVideoPost.media[0])).toBe(
      VIDEO_ASPECT_RATIO,
    );
  });

  it("keeps the legacy 16:9 frame for images and absent media", () => {
    expect(postVideoAspectRatio(mockPost1.media[0])).toBe(
      LEGACY_POST_ASPECT_RATIO,
    );
    expect(postVideoAspectRatio(null)).toBe(LEGACY_POST_ASPECT_RATIO);
    expect(postVideoAspectRatio(undefined)).toBe(LEGACY_POST_ASPECT_RATIO);
  });

  it("uses the backend thumbnail as the poster", () => {
    expect(postVideoPosterUrl(mockVideoPost.media[0])).toBe(
      "https://picsum.photos/seed/p-video/540/960",
    );
    expect(postVideoPosterUrl(mockProcessingVideoPost.media[0])).toBeNull();
    expect(postVideoPosterUrl(null)).toBeNull();
  });

  it("parses the video fixture into the new PostMedia shape", () => {
    const media = parsePost(mockVideoPost)?.media[0];
    expect(media?.kind).toBe("video");
    if (media?.kind !== "video") throw new Error("expected video media");
    expect(media.status).toBe("READY");
    expect(media.visibility).toBe("PUBLIC");
    expect(media.playbackUrl).toContain("playlist.m3u8");
  });
});

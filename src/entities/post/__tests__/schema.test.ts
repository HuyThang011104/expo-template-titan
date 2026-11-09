/**
 * Tests for `entities/post/schema`.
 *
 * - Valid fixtures parse; bad `likeCount`, media kind,
 *   or missing `authorId` return `null`.
 */

import { mockPost1 } from "../__fixtures__";
import {
  parseCreateVideoPostInput,
  parseFeedWireItem,
  parsePost,
} from "../schema";

describe("parsePost", () => {
  it("accepts a valid post fixture", () => {
    expect(parsePost(mockPost1)).toEqual(mockPost1);
  });

  it("returns null for negative likeCount (no throw)", () => {
    expect(parsePost({ ...mockPost1, likeCount: -1 })).toBeNull();
  });

  it("returns null for unknown media kind (no throw)", () => {
    expect(
      parsePost({ ...mockPost1, media: [{ kind: "audio", url: "https://example.com/a.mp3" }] }),
    ).toBeNull();
  });

  it("returns null when authorId is missing (no throw)", () => {
    const { authorId: _omitted, ...withoutAuthor } = mockPost1;
    expect(parsePost(withoutAuthor)).toBeNull();
  });

  it("returns null for non-array media", () => {
    expect(parsePost({ ...mockPost1, media: null })).toBeNull();
  });
});

describe("parseCreateVideoPostInput", () => {
  const valid = {
    body: "Caption",
    videoMediaId: "med_video",
    coverMediaId: "med_cover",
    durationMs: 37_000,
    width: 1080,
    height: 1920,
    hasAudio: true,
  };

  it("accepts a valid video publish input and trims the body", () => {
    expect(parseCreateVideoPostInput({ ...valid, body: "  Caption  " })).toEqual(
      valid,
    );
  });

  it("allows an empty caption", () => {
    expect(parseCreateVideoPostInput({ ...valid, body: "" })?.body).toBe("");
  });

  it("rejects an out-of-range duration", () => {
    expect(parseCreateVideoPostInput({ ...valid, durationMs: 999 })).toBeNull();
    expect(parseCreateVideoPostInput({ ...valid, durationMs: 60_001 })).toBeNull();
  });

  it("requires both media ids", () => {
    expect(parseCreateVideoPostInput({ ...valid, videoMediaId: "" })).toBeNull();
    expect(parseCreateVideoPostInput({ ...valid, coverMediaId: "" })).toBeNull();
  });
});

describe("parseFeedWireItem", () => {
  // Inlined to respect the entity-to-entity boundary, even in tests.
  const author = {
    id: "u-1",
    handle: "ava",
    displayName: "Ava Stone",
    avatarUrl: "https://picsum.photos/seed/u1/200",
  };

  it("accepts a valid wire item", () => {
    expect(parseFeedWireItem({ post: mockPost1, author })).toEqual({
      post: mockPost1,
      author,
    });
  });

  it("returns null when author shape is invalid", () => {
    expect(parseFeedWireItem({ post: mockPost1, author: { id: "u-9" } })).toBeNull();
  });
});

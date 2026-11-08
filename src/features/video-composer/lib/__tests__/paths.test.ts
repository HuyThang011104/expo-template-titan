/**
 * Pure path/key tests for the video draft layout (§9.1).
 */

import { VideoComposerError } from "../errors";
import {
  assertDraftId,
  buildUserKey,
  createDraftId,
  draftIndexStorageKey,
  draftPaths,
  draftStorageKey,
  isDraftId,
  sanitizeUserKeyPart,
  shortHash,
  sourceExtension,
} from "../paths";

const ROOT = "file:///data/Documents/";
const DRAFT_ID = "d8f2b1c4-3a7e-4f10-9b2a-6c1d2e3f4a5b";
const USER_KEY = "user_1.abc123";

describe("video draft paths", () => {
  it("builds a safe, stable user key", () => {
    const key = buildUserKey("user with spaces/&*");

    expect(key).toMatch(/^[A-Za-z0-9_-]+\.[a-z0-9]+$/);
    expect(key).toBe(buildUserKey("user with spaces/&*"));
    expect(key).not.toBe(buildUserKey("user with spaces/&!"));
    expect(sanitizeUserKeyPart("user with spaces/&*")).toMatch(
      /^[A-Za-z0-9_-]+$/,
    );
    expect(sanitizeUserKeyPart("")).toBe("user");
    expect(shortHash("user_1")).toBe(shortHash("user_1"));
    expect(shortHash("user_1")).not.toBe(shortHash("user_2"));
  });

  it("creates UUID draft ids", () => {
    const id = createDraftId();
    expect(isDraftId(id)).toBe(true);
    expect(createDraftId()).not.toBe(id);
  });

  it("maps draft files and export temp files", () => {
    const paths = draftPaths(ROOT, USER_KEY, DRAFT_ID);

    expect(paths.directory).toBe(
      `file:///data/Documents/video-drafts/${USER_KEY}/${DRAFT_ID}`,
    );
    expect(paths.draftJson).toBe(`${paths.directory}/draft.json`);
    expect(paths.draftJsonTmp).toBe(`${paths.directory}/draft.json.tmp`);
    expect(paths.music).toBe(`${paths.directory}/music.m4a`);
    expect(paths.voice).toBe(`${paths.directory}/voice.m4a`);
    expect(paths.cover).toBe(`${paths.directory}/cover.jpg`);
    expect(paths.exportFile).toBe(
      `file:///data/Documents/video-exports/${USER_KEY}/${DRAFT_ID}.mp4`,
    );
    expect(paths.exportTmp).toBe(
      `file:///data/Documents/video-exports/${USER_KEY}/${DRAFT_ID}.tmp.mp4`,
    );
    expect(paths.coverTmp).toBe(
      `file:///data/Documents/video-exports/${USER_KEY}/${DRAFT_ID}.cover.tmp.jpg`,
    );
  });

  it("normalizes source extensions", () => {
    const paths = draftPaths(ROOT, USER_KEY, DRAFT_ID);

    expect(paths.source("MOV")).toBe(`${paths.directory}/source.mov`);
    expect(paths.source("mp4")).toBe(`${paths.directory}/source.mp4`);
    expect(sourceExtension("clip.MOV?token=1")).toBe("mov");
    expect(sourceExtension("clip")).toBe("mp4");
    expect(paths.source("weird/slash")).toBe(`${paths.directory}/source.mp4`);
  });

  it("uses SQLite-safe keys without colons", () => {
    expect(draftStorageKey(USER_KEY, DRAFT_ID)).toBe(
      `videoDraft.${USER_KEY}.${DRAFT_ID}`,
    );
    expect(draftIndexStorageKey(USER_KEY)).toBe(`videoDrafts.${USER_KEY}`);
    expect(draftStorageKey(USER_KEY, DRAFT_ID)).not.toContain(":");
  });

  it("rejects non-UUID draft ids", () => {
    expect(() => assertDraftId("../escape")).toThrow(VideoComposerError);
    expect(() => draftPaths(ROOT, USER_KEY, "../escape")).toThrow(
      VideoComposerError,
    );
  });
});

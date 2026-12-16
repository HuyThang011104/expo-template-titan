/**
 * VC4.3 cleanup rules (§9.6): temp leftovers go; unreferenced drafts/exports
 * only after their age threshold; indexed drafts are never touched.
 */

import {
  cleanupVideoFiles,
  type CleanupEntry,
  type CleanupFileSystem,
} from "../cleanup";
import { userVideoPaths } from "../paths";

const ROOT = "/data/Documents";
const USER_KEY = "user_1.abc";
const NOW = new Date("2026-11-09T12:00:00.000Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function entry(
  name: string,
  overrides: Partial<CleanupEntry> = {},
): CleanupEntry {
  return {
    uri: `/files/${name}`,
    name,
    isDirectory: false,
    modificationTime: NOW.getTime() - 30 * DAY,
    size: 1000,
    ...overrides,
  };
}

function createFs(byDirectory: Record<string, CleanupEntry[]>): {
  fs: CleanupFileSystem;
  deletedFiles: string[];
  deletedDirectories: string[];
} {
  const deletedFiles: string[] = [];
  const deletedDirectories: string[] = [];
  const fs: CleanupFileSystem = {
    async exists(uri) {
      return uri in byDirectory;
    },
    async list(uri) {
      return byDirectory[uri] ?? [];
    },
    async deleteFile(uri) {
      deletedFiles.push(uri);
    },
    async deleteDirectory(uri) {
      deletedDirectories.push(uri);
    },
  };
  return { fs, deletedFiles, deletedDirectories };
}

describe("cleanupVideoFiles", () => {
  it("deletes temp exports and old unreferenced exports, keeps referenced ones", async () => {
    const paths = userVideoPaths(ROOT, USER_KEY);
    const { fs, deletedFiles } = createFs({
      [paths.exportsDirectory]: [
        entry("draft-a.tmp.mp4"),
        entry("draft-a.cover.tmp.jpg"),
        entry("draft-a.mp4"),
        entry("draft-old.mp4"),
        entry("draft-fresh.mp4", {
          modificationTime: NOW.getTime() - 2 * DAY,
        }),
      ],
    });

    const result = await cleanupVideoFiles({
      rootUri: ROOT,
      userKey: USER_KEY,
      indexedDraftIds: new Set(["draft-a"]),
      now: NOW,
      fs,
    });

    expect(result.deletedTemps).toBe(2);
    expect(result.deletedExports).toBe(1);
    expect(deletedFiles).toEqual([
      "/files/draft-a.tmp.mp4",
      "/files/draft-a.cover.tmp.jpg",
      "/files/draft-old.mp4",
    ]);
  });

  it("deletes only unindexed draft folders older than 24h", async () => {
    const paths = userVideoPaths(ROOT, USER_KEY);
    const { fs, deletedDirectories } = createFs({
      [paths.draftsDirectory]: [
        entry("indexed", { isDirectory: true }),
        entry("orphan-old", {
          isDirectory: true,
          modificationTime: NOW.getTime() - 2 * DAY,
        }),
        entry("orphan-fresh", {
          isDirectory: true,
          modificationTime: NOW.getTime() - 2 * HOUR,
        }),
        entry("orphan-unknown", {
          isDirectory: true,
          modificationTime: null,
        }),
      ],
    });

    const result = await cleanupVideoFiles({
      rootUri: ROOT,
      userKey: USER_KEY,
      indexedDraftIds: new Set(["indexed"]),
      now: NOW,
      fs,
    });

    expect(result.deletedDrafts).toBe(2);
    expect(deletedDirectories).toEqual([
      "/files/orphan-old",
      "/files/orphan-unknown",
    ]);
  });

  it("is a no-op when the user folders do not exist", async () => {
    const { fs, deletedFiles, deletedDirectories } = createFs({});

    const result = await cleanupVideoFiles({
      rootUri: ROOT,
      userKey: USER_KEY,
      indexedDraftIds: new Set(),
      now: NOW,
      fs,
    });

    expect(result).toEqual({
      deletedTemps: 0,
      deletedDrafts: 0,
      deletedExports: 0,
    });
    expect(deletedFiles).toHaveLength(0);
    expect(deletedDirectories).toHaveLength(0);
  });
});

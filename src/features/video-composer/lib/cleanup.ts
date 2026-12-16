/**
 * App-start cleanup (VC4.3, spec §9.6).
 *
 * Deletes only files the app owns and that no index/draft references:
 * - leftover `.tmp.mp4` / `.tmp.jpg` export files,
 * - draft folders not present in the index and older than 24h,
 * - exports not referenced by an index entry and older than 7 days.
 *
 * User drafts and referenced sources are never touched. Errors are swallowed
 * per entry so one unreadable file cannot abort the sweep.
 */

import { userVideoPaths } from "./paths";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const ORPHAN_DRAFT_AGE_MS = DAY_MS;
const ORPHAN_EXPORT_AGE_MS = 7 * DAY_MS;

export type CleanupEntry = {
  uri: string;
  name: string;
  isDirectory: boolean;
  /** Epoch ms, or null when the platform cannot report it. */
  modificationTime: number | null;
  size: number;
};

export type CleanupFileSystem = {
  exists(uri: string): Promise<boolean>;
  list(uri: string): Promise<CleanupEntry[]>;
  deleteFile(uri: string): Promise<void>;
  deleteDirectory(uri: string): Promise<void>;
};

export type CleanupInput = {
  rootUri: string;
  userKey: string;
  /** Draft ids currently indexed for this user. */
  indexedDraftIds: ReadonlySet<string>;
  now: Date;
  fs: CleanupFileSystem;
};

export type CleanupResult = {
  deletedTemps: number;
  deletedDrafts: number;
  deletedExports: number;
};

function isOlderThan(
  modificationTime: number | null,
  nowMs: number,
  ageMs: number,
): boolean {
  // Missing mtime is treated as old: the app cannot prove the file is fresh.
  if (modificationTime === null) return true;
  return nowMs - modificationTime > ageMs;
}

function isTempExport(name: string): boolean {
  return name.endsWith(".tmp.mp4") || name.endsWith(".tmp.jpg");
}

function draftIdFromExport(name: string): string | null {
  if (!name.endsWith(".mp4")) return null;
  return name.slice(0, -".mp4".length);
}

export async function cleanupVideoFiles(
  input: CleanupInput,
): Promise<CleanupResult> {
  const { rootUri, userKey, indexedDraftIds, now, fs } = input;
  const nowMs = now.getTime();
  const paths = userVideoPaths(rootUri, userKey);
  const result: CleanupResult = {
    deletedTemps: 0,
    deletedDrafts: 0,
    deletedExports: 0,
  };

  // Exports: temp leftovers always go; unreferenced MP4s only after 7 days.
  if (await fs.exists(paths.exportsDirectory)) {
    const entries = await fs.list(paths.exportsDirectory);
    for (const entry of entries) {
      if (entry.isDirectory) continue;
      try {
        if (isTempExport(entry.name)) {
          await fs.deleteFile(entry.uri);
          result.deletedTemps += 1;
          continue;
        }
        const draftId = draftIdFromExport(entry.name);
        if (
          draftId !== null &&
          !indexedDraftIds.has(draftId) &&
          isOlderThan(entry.modificationTime, nowMs, ORPHAN_EXPORT_AGE_MS)
        ) {
          await fs.deleteFile(entry.uri);
          result.deletedExports += 1;
        }
      } catch {
        // Unreadable/busy file: leave it for the next sweep.
      }
    }
  }

  // Draft folders: only unindexed folders older than 24h. Indexed folder names
  // are never deleted here, even when the draft is old.
  if (await fs.exists(paths.draftsDirectory)) {
    const entries = await fs.list(paths.draftsDirectory);
    for (const entry of entries) {
      if (!entry.isDirectory || indexedDraftIds.has(entry.name)) continue;
      if (!isOlderThan(entry.modificationTime, nowMs, ORPHAN_DRAFT_AGE_MS)) {
        continue;
      }
      try {
        await fs.deleteDirectory(entry.uri);
        result.deletedDrafts += 1;
      } catch {
        // Best effort.
      }
    }
  }

  return result;
}

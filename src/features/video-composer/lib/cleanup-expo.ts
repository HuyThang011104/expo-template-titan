/**
 * expo-file-system adapter for the cleanup sweep. Kept separate from the pure
 * `cleanup.ts` so the rules stay unit-testable without native modules.
 */

import { Directory, File } from "expo-file-system";

import type { CleanupEntry, CleanupFileSystem } from "./cleanup";

function directoryModificationTime(directory: Directory): number | null {
  // `Directory` has no mtime; the draft JSON is the authoritative timestamp.
  try {
    const json = new File(directory, "draft.json");
    return json.exists ? json.modificationTime : null;
  } catch {
    return null;
  }
}

export const expoCleanupFileSystem: CleanupFileSystem = {
  async exists(uri) {
    try {
      return new Directory(uri).exists;
    } catch {
      return false;
    }
  },

  async list(uri) {
    const entries: CleanupEntry[] = [];
    let items: (Directory | File)[];
    try {
      items = new Directory(uri).list();
    } catch {
      return entries;
    }
    for (const item of items) {
      if (item instanceof Directory) {
        entries.push({
          uri: item.uri,
          name: item.name,
          isDirectory: true,
          modificationTime: directoryModificationTime(item),
          size: item.size ?? 0,
        });
      } else {
        entries.push({
          uri: item.uri,
          name: item.name,
          isDirectory: false,
          modificationTime: item.modificationTime,
          size: item.size,
        });
      }
    }
    return entries;
  },

  async deleteFile(uri) {
    const file = new File(uri);
    if (file.exists) file.delete();
  },

  async deleteDirectory(uri) {
    const directory = new Directory(uri);
    if (directory.exists) directory.delete();
  },
};

/**
 * Internal video draft repository (VC1.3).
 *
 * - Draft JSON lives on disk (`draft.json`, atomic temp+move); the SQLite value
 *   is only an index summary. Source/export files are never stored in SQLite.
 * - Storage and filesystem are injected so unit tests never touch expo-sqlite
 *   or the native filesystem.
 * - Saves never delete data. Corrupt/future drafts throw typed errors and keep
 *   the original bytes for a later app version.
 */

import { Directory, File } from "expo-file-system";

import type {
  VideoDraft,
  VideoDraftExport,
  VideoDraftIndexEntry,
  VideoDraftUploadPatch,
  VideoExportStatus,
} from "../types";
import {
  createVideoDraft,
  parseVideoDraftIndex,
  parseVideoDraftJson,
  serializeVideoDraft,
  validateVideoDraft,
  type CreateVideoDraftInput,
} from "./draft-schema";
import { VideoComposerError } from "./errors";
import { VIDEO_LIMITS } from "./limits";
import {
  assertDraftId,
  buildUserKey,
  draftIndexStorageKey,
  draftPaths,
  draftStorageKey,
  type VideoDraftPaths,
} from "./paths";

export type VideoDraftStorage = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
};

export type VideoDraftFileSystem = {
  ensureDirectory(uri: string): Promise<void>;
  exists(uri: string): Promise<boolean>;
  readText(uri: string): Promise<string>;
  writeTextAtomically(
    targetUri: string,
    tempUri: string,
    contents: string,
  ): Promise<void>;
  deleteFile(uri: string): Promise<void>;
  deleteDirectory(uri: string): Promise<void>;
};

export type VideoDraftStoreDependencies = {
  rootUri: string;
  storage: VideoDraftStorage;
  fs: VideoDraftFileSystem;
  now?: () => Date;
};

export type VideoDraftLoadResult = {
  draft: VideoDraft;
  sourceMissing: boolean;
  exportMissing: boolean;
  exportStale: boolean;
  musicMissing: boolean;
  voiceMissing: boolean;
};

export type VideoDraftStore = {
  paths(userId: string, draftId: string): VideoDraftPaths;
  listIndex(userId: string): Promise<VideoDraftIndexEntry[]>;
  loadDraft(userId: string, draftId: string): Promise<VideoDraft>;
  openDraft(userId: string, draftId: string): Promise<VideoDraftLoadResult>;
  createDraft(input: CreateVideoDraftInput): Promise<VideoDraft>;
  saveDraft(draft: VideoDraft): Promise<VideoDraft>;
  /**
   * Persist export metadata without bumping `updatedAt`. A fresh export must
   * stay `ready`; only a later user edit makes it `stale`.
   */
  saveExport(
    userId: string,
    draftId: string,
    nextExport: VideoDraftExport | null,
  ): Promise<VideoDraft>;
  /** Persist upload checkpoints without marking a ready export stale. */
  saveUpload(
    userId: string,
    draftId: string,
    patch: VideoDraftUploadPatch,
  ): Promise<VideoDraft>;
  deleteDraft(userId: string, draftId: string): Promise<void>;
  /** Remove every draft + export for one user (Drafts "Delete all"). */
  deleteAllDrafts(userId: string): Promise<void>;
};

/** Real filesystem adapter for expo-file-system SDK 57 (`File`/`Directory`). */
export const expoDraftFileSystem: VideoDraftFileSystem = {
  async ensureDirectory(uri) {
    const directory = new Directory(uri);
    if (!directory.exists) {
      directory.create({ intermediates: true, idempotent: true });
    }
  },

  async exists(uri) {
    try {
      if (new File(uri).exists) return true;
    } catch {
      // Not a file; fall through to the directory probe.
    }
    try {
      return new Directory(uri).exists;
    } catch {
      return false;
    }
  },

  async readText(uri) {
    return new File(uri).text();
  },

  async writeTextAtomically(targetUri, tempUri, contents) {
    const temp = new File(tempUri);
    temp.create({ overwrite: true, intermediates: true });
    temp.write(contents);
    await temp.move(new File(targetUri), { overwrite: true });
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

function captionPreview(caption: string): string {
  return caption.replace(/\s+/g, " ").trim().slice(0, 80);
}

function resolveExportStatus(draft: VideoDraft): VideoExportStatus {
  if (!draft.export) return "not_exported";
  if (Date.parse(draft.updatedAt) > Date.parse(draft.export.createdAt)) {
    return "stale";
  }
  return draft.export.status;
}

function sortIndex(
  entries: VideoDraftIndexEntry[],
): VideoDraftIndexEntry[] {
  return [...entries].sort(
    (left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt),
  );
}

export function createVideoDraftStore(
  dependencies: VideoDraftStoreDependencies,
): VideoDraftStore {
  const { rootUri, storage, fs } = dependencies;
  const now = dependencies.now ?? (() => new Date());

  const pathsFor = (userId: string, draftId: string): VideoDraftPaths =>
    draftPaths(rootUri, buildUserKey(userId), draftId);

  async function readIndex(userId: string): Promise<VideoDraftIndexEntry[]> {
    const raw = await storage.get(draftIndexStorageKey(buildUserKey(userId)));
    if (raw === null) return [];
    return parseVideoDraftIndex(raw);
  }

  async function writeIndex(
    userId: string,
    entries: VideoDraftIndexEntry[],
  ): Promise<void> {
    const key = draftIndexStorageKey(buildUserKey(userId));
    if (entries.length === 0) {
      await storage.remove(key);
      return;
    }
    await storage.set(key, JSON.stringify(entries));
  }

  async function toIndexEntry(
    draft: VideoDraft,
    paths: VideoDraftPaths,
  ): Promise<VideoDraftIndexEntry> {
    const coverPath = (await fs.exists(paths.cover)) ? paths.cover : null;
    return {
      id: draft.id,
      updatedAt: draft.updatedAt,
      durationMs: draft.trim.endMs - draft.trim.startMs,
      coverPath,
      captionPreview: captionPreview(draft.caption),
      exportStatus: resolveExportStatus(draft),
    };
  }

  async function writeDraftJson(
    draft: VideoDraft,
    paths: VideoDraftPaths,
  ): Promise<void> {
    const json = serializeVideoDraft(draft);
    // D13: SQLite JSON + a document-directory mirror. The file write is atomic;
    // the SQLite copy is the transactional read path.
    await fs.writeTextAtomically(paths.draftJson, paths.draftJsonTmp, json);
    await storage.set(
      draftStorageKey(buildUserKey(draft.userId), draft.id),
      json,
    );
  }

  async function loadDraft(
    userId: string,
    draftId: string,
  ): Promise<VideoDraft> {
    assertDraftId(draftId);
    const userKey = buildUserKey(userId);
    const raw = await storage.get(draftStorageKey(userKey, draftId));
    if (raw !== null) {
      return parseVideoDraftJson(raw, userId);
    }

    // Fallback to the file mirror if the SQLite row was lost but the file
    // survived. Missing both means the draft is genuinely gone.
    try {
      const mirror = await fs.readText(
        draftPaths(rootUri, userKey, draftId).draftJson,
      );
      return parseVideoDraftJson(mirror, userId);
    } catch (migrationError) {
      if (migrationError instanceof VideoComposerError) throw migrationError;
      throw new VideoComposerError("DRAFT_NOT_FOUND");
    }
  }

  async function removeDraft(userId: string, draftId: string): Promise<void> {
    assertDraftId(draftId);
    const userKey = buildUserKey(userId);
    const index = await readIndex(userId);
    await writeIndex(
      userId,
      index.filter((entry) => entry.id !== draftId),
    );
    await storage.remove(draftStorageKey(userKey, draftId));

    const paths = draftPaths(rootUri, userKey, draftId);
    await fs.deleteDirectory(paths.directory);
    await fs.deleteFile(paths.exportFile);
    await fs.deleteFile(paths.exportTmp);
    await fs.deleteFile(paths.coverTmp);
  }

  return {
    paths: pathsFor,

    async listIndex(userId) {
      return sortIndex(await readIndex(userId));
    },

    loadDraft,

    async openDraft(userId, draftId) {
      const draft = await loadDraft(userId, draftId);
      const sourceMissing = !(await fs.exists(draft.source.path));
      const exportMissing = draft.export
        ? !(await fs.exists(draft.export.path))
        : false;
      const musicMissing = draft.audio.music
        ? !(await fs.exists(draft.audio.music.path))
        : false;
      const voiceMissing = draft.audio.voice
        ? !(await fs.exists(draft.audio.voice.path))
        : false;
      const exportStale =
        draft.export !== null &&
        Date.parse(draft.updatedAt) > Date.parse(draft.export.createdAt);

      return {
        draft,
        sourceMissing,
        exportMissing,
        exportStale,
        musicMissing,
        voiceMissing,
      };
    },

    async createDraft(input) {
      const index = await readIndex(input.userId);
      if (index.length >= VIDEO_LIMITS.maxDrafts) {
        throw new VideoComposerError("DRAFT_LIMIT_REACHED");
      }

      const draft = createVideoDraft({ ...input, now: input.now ?? now() });
      const paths = pathsFor(draft.userId, draft.id);
      await fs.ensureDirectory(paths.directory);
      await writeDraftJson(draft, paths);

      const entry = await toIndexEntry(draft, paths);
      await writeIndex(
        draft.userId,
        sortIndex([entry, ...index.filter((item) => item.id !== draft.id)]),
      );
      return draft;
    },

    async saveDraft(draft) {
      const validated = validateVideoDraft(draft);
      const paths = pathsFor(validated.userId, validated.id);
      await fs.ensureDirectory(paths.directory);
      await writeDraftJson(validated, paths);

      const index = await readIndex(validated.userId);
      const entry = await toIndexEntry(validated, paths);
      await writeIndex(
        validated.userId,
        sortIndex([
          entry,
          ...index.filter((item) => item.id !== validated.id),
        ]),
      );
      return validated;
    },

    async saveExport(userId, draftId, nextExport) {
      assertDraftId(draftId);
      const draft = await loadDraft(userId, draftId);
      // A fresh export regenerates the cover file, so a previously uploaded
      // cover no longer matches; force the next publish to re-upload it.
      const exportChanged =
        nextExport !== null &&
        (draft.export === null ||
          draft.export.createdAt !== nextExport.createdAt ||
          draft.export.path !== nextExport.path);
      const validated = validateVideoDraft({
        ...draft,
        export: nextExport,
        ...(exportChanged && draft.coverMediaId !== null ? { coverMediaId: null } : {}),
      });
      const paths = pathsFor(userId, draftId);
      await fs.ensureDirectory(paths.directory);
      await writeDraftJson(validated, paths);

      const index = await readIndex(userId);
      const entry = await toIndexEntry(validated, paths);
      await writeIndex(
        userId,
        sortIndex([entry, ...index.filter((item) => item.id !== validated.id)]),
      );
      return validated;
    },

    async saveUpload(userId, draftId, patch) {
      assertDraftId(draftId);
      const draft = await loadDraft(userId, draftId);
      const validated = validateVideoDraft({
        ...draft,
        ...(patch.coverMediaId !== undefined
          ? { coverMediaId: patch.coverMediaId }
          : {}),
        ...(patch.upload !== undefined ? { upload: patch.upload } : {}),
      });
      const paths = pathsFor(userId, draftId);
      await fs.ensureDirectory(paths.directory);
      await writeDraftJson(validated, paths);

      const index = await readIndex(userId);
      const entry = await toIndexEntry(validated, paths);
      await writeIndex(
        userId,
        sortIndex([entry, ...index.filter((item) => item.id !== validated.id)]),
      );
      return validated;
    },

    deleteDraft: removeDraft,

    async deleteAllDrafts(userId) {
      const index = await readIndex(userId);
      for (const entry of index) {
        await removeDraft(userId, entry.id);
      }
    },
  };
}

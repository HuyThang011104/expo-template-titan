/**
 * VC1.3 draft repository: atomic writes, index limits/sorting, corrupt JSON,
 * version gating, missing media, and idempotent delete.
 */

import type { VideoDraftSource, VideoDraftTrim } from "../../types";
import {
  createVideoDraftStore,
  type VideoDraftFileSystem,
  type VideoDraftStorage,
} from "../draft-store";
import {
  buildUserKey,
  draftIndexStorageKey,
  draftStorageKey,
} from "../paths";

const ROOT = "file:///data/Documents/";
const USER_ID = "user_1";
const USER_KEY = buildUserKey(USER_ID);

const SOURCE: VideoDraftSource = {
  path: "file:///tmp/source.mp4",
  mimeType: "video/mp4",
  width: 1080,
  height: 1920,
  durationMs: 37_000,
  fileSize: 48_000_000,
  rotationDegrees: 0,
  codec: "h264",
  bitDepth: 8,
  isHdr: false,
  hasAudio: true,
};

const TRIM: VideoDraftTrim = { startMs: 0, endMs: 10_000 };

type FakeStorage = VideoDraftStorage & { map: Map<string, string> };

function fakeStorage(): FakeStorage {
  const map = new Map<string, string>();
  return {
    map,
    get: async (key) => map.get(key) ?? null,
    set: async (key, value) => {
      map.set(key, value);
    },
    remove: async (key) => {
      map.delete(key);
    },
  };
}

type FakeFs = {
  fs: VideoDraftFileSystem;
  files: Map<string, string>;
  dirs: Set<string>;
  writes: { target: string; temp: string }[];
};

function fakeFs(): FakeFs {
  const files = new Map<string, string>();
  const dirs = new Set<string>();
  const writes: { target: string; temp: string }[] = [];

  const fs: VideoDraftFileSystem = {
    async ensureDirectory(uri) {
      dirs.add(uri);
    },
    async exists(uri) {
      return files.has(uri) || dirs.has(uri);
    },
    async readText(uri) {
      const value = files.get(uri);
      if (value === undefined) throw new Error("missing file");
      return value;
    },
    async writeTextAtomically(target, temp, contents) {
      writes.push({ target, temp });
      files.set(target, contents);
      files.delete(temp);
    },
    async deleteFile(uri) {
      files.delete(uri);
    },
    async deleteDirectory(uri) {
      dirs.delete(uri);
      for (const file of [...files.keys()]) {
        if (file.startsWith(`${uri}/`)) files.delete(file);
      }
      for (const dir of [...dirs]) {
        if (dir.startsWith(`${uri}/`)) dirs.delete(dir);
      }
    },
  };

  return { fs, files, dirs, writes };
}

function setup() {
  const storage = fakeStorage();
  const fake = fakeFs();
  let clock = Date.parse("2026-11-08T09:50:00.000Z");
  const store = createVideoDraftStore({
    rootUri: ROOT,
    storage,
    fs: fake.fs,
    now: () => new Date((clock += 1_000)),
  });
  return { store, storage, fake };
}

describe("video draft store", () => {
  it("creates draft JSON and an index summary", async () => {
    const { store, storage, fake } = setup();

    const draft = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });

    const jsonKey = draftStorageKey(USER_KEY, draft.id);
    const raw = storage.map.get(jsonKey);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw as string)).toMatchObject({
      id: draft.id,
      userId: USER_ID,
      lastStep: "edit",
      schemaVersion: 1,
    });
    expect(fake.dirs.has(store.paths(USER_ID, draft.id).directory)).toBe(true);

    const index = await store.listIndex(USER_ID);
    expect(index).toEqual([
      {
        id: draft.id,
        updatedAt: draft.updatedAt,
        durationMs: 10_000,
        coverPath: null,
        captionPreview: "",
        exportStatus: "not_exported",
      },
    ]);
  });

  it("saves atomically through draft.json.tmp and refreshes the index", async () => {
    const { store, fake } = setup();
    const draft = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });
    const paths = store.paths(USER_ID, draft.id);
    fake.writes.length = 0;

    const saved = await store.saveDraft({
      ...draft,
      caption: "Hello\nworld",
      updatedAt: "2026-11-08T10:02:13.000Z",
    });

    expect(saved.caption).toBe("Hello\nworld");
    expect(fake.writes).toContainEqual({
      target: paths.draftJson,
      temp: paths.draftJsonTmp,
    });
    expect(fake.files.get(paths.draftJson)).toContain("Hello\\nworld");

    const [entry] = await store.listIndex(USER_ID);
    expect(entry.updatedAt).toBe("2026-11-08T10:02:13.000Z");
    expect(entry.captionPreview).toBe("Hello world");
  });

  it("stores export metadata without marking the draft stale", async () => {
    const { store } = setup();
    const draft = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });
    const createdAt = "2026-11-08T10:05:00.000Z";

    const saved = await store.saveExport(USER_ID, draft.id, {
      status: "ready",
      path: store.paths(USER_ID, draft.id).exportFile,
      width: 1080,
      height: 1920,
      durationMs: 10_000,
      fileSize: 4_000_000,
      createdAt,
      errorCode: null,
    });

    expect(saved.updatedAt).toBe(draft.updatedAt);
    expect(saved.export).toMatchObject({ status: "ready", createdAt });
    const [entry] = await store.listIndex(USER_ID);
    expect(entry.exportStatus).toBe("ready");
  });

  it("stores upload checkpoints without marking the draft stale", async () => {
    const { store } = setup();
    const draft = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });

    const saved = await store.saveUpload(USER_ID, draft.id, {
      coverMediaId: "med_cover",
      upload: {
        mediaId: "med_video",
        uploadUrl: "https://upload.example/video",
        expiresAt: "2026-11-08T10:05:00.000Z",
        status: "ready",
      },
    });

    expect(saved.updatedAt).toBe(draft.updatedAt);
    expect(saved).toMatchObject({
      coverMediaId: "med_cover",
      upload: { mediaId: "med_video", status: "ready" },
    });
  });

  it("reloads upload checkpoints after a kill (resume without re-upload)", async () => {
    const { store } = setup();
    const draft = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });
    await store.saveUpload(USER_ID, draft.id, {
      coverMediaId: "med_cover",
      upload: {
        mediaId: "med_video",
        uploadUrl: "https://upload.example/video",
        expiresAt: "2026-11-08T10:05:00.000Z",
        status: "processing",
      },
    });

    // A fresh store instance replays the same disk bytes a relaunched app sees.
    const reloaded = await store.loadDraft(USER_ID, draft.id);

    expect(reloaded.coverMediaId).toBe("med_cover");
    expect(reloaded.upload).toMatchObject({
      mediaId: "med_video",
      status: "processing",
    });
  });

  it("clears an uploaded cover when a new export replaces the cover file", async () => {
    const { store } = setup();
    const draft = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });
    await store.saveUpload(USER_ID, draft.id, { coverMediaId: "med_cover" });

    const saved = await store.saveExport(USER_ID, draft.id, {
      status: "ready",
      path: store.paths(USER_ID, draft.id).exportFile,
      width: 1080,
      height: 1920,
      durationMs: 10_000,
      fileSize: 4_000_000,
      createdAt: "2026-11-08T10:05:00.000Z",
      errorCode: null,
    });

    expect(saved.coverMediaId).toBeNull();
  });

  it("marks an export stale after a later draft edit", async () => {
    const { store } = setup();
    const draft = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });
    await store.saveExport(USER_ID, draft.id, {
      status: "ready",
      path: store.paths(USER_ID, draft.id).exportFile,
      width: 1080,
      height: 1920,
      durationMs: 10_000,
      fileSize: 4_000_000,
      createdAt: "2026-11-08T10:05:00.000Z",
      errorCode: null,
    });

    const withExport = await store.loadDraft(USER_ID, draft.id);
    await store.saveDraft({
      ...withExport,
      updatedAt: "2026-11-08T10:10:00.000Z",
    });

    const [entry] = await store.listIndex(USER_ID);
    expect(entry.exportStatus).toBe("stale");
  });

  it("sorts the index newest first", async () => {
    const { store } = setup();
    const first = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });
    const second = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });

    const index = await store.listIndex(USER_ID);
    expect(index.map((entry) => entry.id)).toEqual([second.id, first.id]);
  });

  it("rejects corrupt JSON without deleting it", async () => {
    const { store, storage } = setup();
    const draft = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });
    const key = draftStorageKey(USER_KEY, draft.id);
    storage.map.set(key, "{not json");

    await expect(store.loadDraft(USER_ID, draft.id)).rejects.toMatchObject({
      code: "DRAFT_INVALID",
    });
    expect(storage.map.get(key)).toBe("{not json");
  });

  it("rejects future schema versions without deleting them", async () => {
    const { store, storage } = setup();
    const draft = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });
    const key = draftStorageKey(USER_KEY, draft.id);
    const future = { ...JSON.parse(storage.map.get(key) as string), schemaVersion: 2 };
    storage.map.set(key, JSON.stringify(future));

    await expect(store.loadDraft(USER_ID, draft.id)).rejects.toMatchObject({
      code: "DRAFT_VERSION_UNSUPPORTED",
    });
    expect(storage.map.get(key)).toBe(JSON.stringify(future));
  });

  it("flags a missing source on open", async () => {
    const { store, fake } = setup();
    const draft = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });

    expect((await store.openDraft(USER_ID, draft.id)).sourceMissing).toBe(true);

    fake.files.set(SOURCE.path, "video");
    expect((await store.openDraft(USER_ID, draft.id)).sourceMissing).toBe(
      false,
    );
  });

  it("caps a user at 20 drafts without deleting older ones", async () => {
    const { store } = setup();

    for (let count = 0; count < 20; count += 1) {
      await store.createDraft({
        userId: USER_ID,
        source: SOURCE,
        trim: TRIM,
      });
    }

    await expect(
      store.createDraft({ userId: USER_ID, source: SOURCE, trim: TRIM }),
    ).rejects.toMatchObject({ code: "DRAFT_LIMIT_REACHED" });
    expect(await store.listIndex(USER_ID)).toHaveLength(20);
  });

  it("deletes index, JSON, files, and export idempotently", async () => {
    const { store, storage, fake } = setup();
    const draft = await store.createDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: TRIM,
    });
    const paths = store.paths(USER_ID, draft.id);
    fake.files.set(paths.exportFile, "mp4");
    fake.files.set(paths.exportTmp, "mp4");
    fake.files.set(paths.coverTmp, "jpg");

    await store.deleteDraft(USER_ID, draft.id);

    expect(storage.map.has(draftStorageKey(USER_KEY, draft.id))).toBe(false);
    expect(storage.map.has(draftIndexStorageKey(USER_KEY))).toBe(false);
    expect(fake.dirs.has(paths.directory)).toBe(false);
    expect(fake.files.has(paths.exportFile)).toBe(false);
    expect(fake.files.has(paths.exportTmp)).toBe(false);
    expect(fake.files.has(paths.coverTmp)).toBe(false);

    await expect(store.deleteDraft(USER_ID, draft.id)).resolves.toBeUndefined();
  });
});

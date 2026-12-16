/**
 * Deterministic on-disk layout for video drafts and exports (§9.1).
 *
 * Pure string helpers: the store turns these URIs into `File`/`Directory`
 * objects. `userKey` is `sanitize(userId).shortHash(userId)` so two users can
 * never share a folder, and `draftId` must be a UUID to stop path traversal.
 */

import { VideoComposerError } from "./errors";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const INVALID_USER_KEY_CHAR = /[^A-Za-z0-9_-]/g;
const EXTENSION_PATTERN = /^[a-z0-9]{1,8}$/;

export type VideoDraftPaths = {
  directory: string;
  draftJson: string;
  draftJsonTmp: string;
  music: string;
  voice: string;
  cover: string;
  source: (extension: string) => string;
  exportsDirectory: string;
  exportFile: string;
  exportTmp: string;
  coverTmp: string;
};

export function isDraftId(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function assertDraftId(value: string): void {
  if (!isDraftId(value)) {
    throw new VideoComposerError("DRAFT_INVALID", "Invalid draft id");
  }
}

export function createDraftId(): string {
  const cryptoApi = (
    globalThis as { crypto?: { randomUUID?: () => string } }
  ).crypto;
  if (typeof cryptoApi?.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }

  const bytes = new Uint8Array(16);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function sanitizeUserKeyPart(userId: string): string {
  const cleaned = userId
    .replace(INVALID_USER_KEY_CHAR, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned.length > 0 ? cleaned : "user";
}

/** FNV-1a 32-bit, base36 — stable, short, and dependency-free. */
export function shortHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function buildUserKey(userId: string): string {
  return `${sanitizeUserKeyPart(userId)}.${shortHash(userId)}`;
}

export function sourceExtension(fileNameOrUri: string, fallback = "mp4"): string {
  const path = fileNameOrUri.split(/[?#]/, 1)[0] ?? "";
  const dot = path.lastIndexOf(".");
  if (dot < 0) return fallback;
  const extension = path.slice(dot + 1).toLowerCase();
  return EXTENSION_PATTERN.test(extension) ? extension : fallback;
}

function stripTrailingSlashes(uri: string): string {
  let out = uri;
  while (out.endsWith("/") && !out.endsWith("://")) {
    out = out.slice(0, -1);
  }
  return out;
}

function joinUri(base: string, ...parts: string[]): string {
  return [
    stripTrailingSlashes(base),
    ...parts.map((part) => part.replace(/^\/+|\/+$/g, "")),
  ].join("/");
}

export type VideoUserPaths = {
  draftsDirectory: string;
  exportsDirectory: string;
};

/** Per-user roots used by listing and cleanup (no draftId required). */
export function userVideoPaths(
  rootUri: string,
  userKey: string,
): VideoUserPaths {
  return {
    draftsDirectory: joinUri(rootUri, "video-drafts", userKey),
    exportsDirectory: joinUri(rootUri, "video-exports", userKey),
  };
}

export function draftPaths(
  rootUri: string,
  userKey: string,
  draftId: string,
): VideoDraftPaths {
  assertDraftId(draftId);

  const directory = joinUri(rootUri, "video-drafts", userKey, draftId);
  const exportsDirectory = joinUri(rootUri, "video-exports", userKey);

  return {
    directory,
    draftJson: joinUri(directory, "draft.json"),
    draftJsonTmp: joinUri(directory, "draft.json.tmp"),
    music: joinUri(directory, "music.m4a"),
    voice: joinUri(directory, "voice.m4a"),
    cover: joinUri(directory, "cover.jpg"),
    source: (extension: string) =>
      joinUri(directory, `source.${sourceExtension(`x.${extension}`)}`),
    exportsDirectory,
    exportFile: joinUri(exportsDirectory, `${draftId}.mp4`),
    exportTmp: joinUri(exportsDirectory, `${draftId}.tmp.mp4`),
    coverTmp: joinUri(exportsDirectory, `${draftId}.cover.tmp.jpg`),
  };
}

export function draftStorageKey(userKey: string, draftId: string): string {
  assertDraftId(draftId);
  return `videoDraft.${userKey}.${draftId}`;
}

export function draftIndexStorageKey(userKey: string): string {
  return `videoDrafts.${userKey}`;
}

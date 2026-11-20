/**
 * Storage remote API (S6).
 *
 * Calls shared `client` and validates via the entity parsers.
 * No caching here; only `queries.ts` owns the prefs/usage keys.
 * Mock transport answers in `shared/api/mock-handlers.ts`.
 */

import { client } from "@/shared/api";
import { endpoints } from "@/shared/api/endpoints";

import type { StoragePlaybackPrefs, StorageUsage } from "./model";
import { parseStoragePlaybackPrefs, parseStorageUsage } from "./schema";
import type { UpdateStoragePrefsInput } from "./schema";

export type FetchOptions = {
  fetchImpl?: typeof fetch;
};

/** GET `/storage/preferences` → playback prefs. */
export async function fetchStoragePrefs(
  opts: FetchOptions = {},
): Promise<StoragePlaybackPrefs | null> {
  const data = await client.get<unknown>(endpoints.storagePrefs(), {
    fetchImpl: opts.fetchImpl,
  });
  return parseStoragePlaybackPrefs(data);
}

/**
 * PUT `/storage/preferences` (partial) → full prefs.
 * Throws on transport/HTTP errors (400 = unknown key / wrong type).
 */
export async function updateStoragePrefsRemote(
  patch: UpdateStoragePrefsInput,
  opts: FetchOptions = {},
): Promise<StoragePlaybackPrefs | null> {
  const data = await client.put<unknown>(endpoints.storagePrefs(), patch, {
    fetchImpl: opts.fetchImpl,
  });
  return parseStoragePlaybackPrefs(data);
}

/** GET `/storage/usage` → cache + media bytes. */
export async function fetchStorageUsage(
  opts: FetchOptions = {},
): Promise<StorageUsage | null> {
  const data = await client.get<unknown>(endpoints.storageUsage(), {
    fetchImpl: opts.fetchImpl,
  });
  return parseStorageUsage(data);
}

/**
 * POST `/storage/clear` → usage with `cacheBytes: 0`.
 * Throws on transport/HTTP errors.
 */
export async function clearCacheRemote(opts: FetchOptions = {}): Promise<StorageUsage | null> {
  const data = await client.post<unknown>(endpoints.storageClear(), {}, {
    fetchImpl: opts.fetchImpl,
  });
  return parseStorageUsage(data);
}

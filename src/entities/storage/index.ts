/**
 * Public API for `entities/storage`.
 *
 * Outside code must import from here only — no deep imports.
 * Does not export: raw schemas.
 */

export type { AutoplayMode, StoragePlaybackPrefs, StorageUsage } from "./model";
export { formatStorageBytes } from "./model";
export {
  parseStoragePlaybackPrefs,
  parseStorageUsage,
  parseUpdateStoragePrefsInput,
  type UpdateStoragePrefsInput,
} from "./schema";
export {
  clearCacheRemote,
  fetchStoragePrefs,
  fetchStorageUsage,
  updateStoragePrefsRemote,
  type FetchOptions as StorageFetchOptions,
} from "./api";
export {
  useClearCache,
  useStoragePrefs,
  useStorageUsage,
  useUpdateStoragePrefs,
  type QueryFetchOptions as UseStorageOptions,
} from "./queries";

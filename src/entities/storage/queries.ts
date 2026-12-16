/**
 * Storage queries (S6).
 *
 * Playback prefs flip optimistically with rollback (same discipline as
 * notif prefs/security login alerts); transport failures surface inline
 * with per-row retry. Clearing the cache waits for the mock and then
 * writes the returned zero-cache usage straight into the cache.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/shared/query";

import {
  clearCacheRemote,
  fetchStoragePrefs,
  fetchStorageUsage,
  updateStoragePrefsRemote,
} from "./api";
import type { StoragePlaybackPrefs } from "./model";
import { parseUpdateStoragePrefsInput } from "./schema";
import type { UpdateStoragePrefsInput } from "./schema";

export type QueryFetchOptions = {
  fetchImpl?: typeof fetch;
};

export function useStoragePrefs(opts: QueryFetchOptions = {}) {
  return useQuery({
    queryKey: queryKeys.storagePrefs(),
    queryFn: async () => {
      const prefs = await fetchStoragePrefs(opts);
      if (!prefs) throw new Error("Couldn't load playback settings.");
      return prefs;
    },
    staleTime: 30_000,
  });
}

export function useUpdateStoragePrefs(opts: QueryFetchOptions = {}) {
  const qc = useQueryClient();
  const key = queryKeys.storagePrefs();
  return useMutation({
    mutationFn: async (patch: UpdateStoragePrefsInput) => {
      const parsed = parseUpdateStoragePrefsInput(patch);
      if (!parsed) throw new Error("Invalid playback setting. Tap to retry.");
      const next = await updateStoragePrefsRemote(parsed, opts);
      if (!next) throw new Error("Couldn't save playback settings. Tap to retry.");
      return next;
    },
    onMutate: async (patch: UpdateStoragePrefsInput) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<StoragePlaybackPrefs>(key);
      if (previous) qc.setQueryData(key, { ...previous, ...patch });
      return { previous };
    },
    onError: (_error, _patch, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
    },
  });
}

export function useStorageUsage(opts: QueryFetchOptions = {}) {
  return useQuery({
    queryKey: queryKeys.storageUsage(),
    queryFn: async () => {
      const usage = await fetchStorageUsage(opts);
      if (!usage) throw new Error("Couldn't load storage usage.");
      return usage;
    },
    staleTime: 30_000,
  });
}

export function useClearCache(opts: QueryFetchOptions = {}) {
  const qc = useQueryClient();
  const key = queryKeys.storageUsage();
  return useMutation({
    mutationFn: async () => {
      const usage = await clearCacheRemote(opts);
      if (!usage) throw new Error("Couldn't clear cache. Tap to retry.");
      return usage;
    },
    onSuccess: (usage) => {
      qc.setQueryData(key, usage);
    },
  });
}

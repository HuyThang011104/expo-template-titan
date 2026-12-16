/**
 * Mute list query (S3).
 *
 * Read-only: mute/unmute mutations stay in `entities/user` so the canonical
 * relationship cache flips feed/profile surfaces too.
 */

import { useQuery } from "@tanstack/react-query";

import { queryKeys } from "@/shared/query";

import { fetchMutedUsers } from "./api";

export type QueryFetchOptions = {
  fetchImpl?: typeof fetch;
};

export function useMutedUsers(opts: QueryFetchOptions = {}) {
  return useQuery({
    queryKey: queryKeys.mutes(),
    queryFn: () => fetchMutedUsers(opts),
    staleTime: 30_000,
  });
}

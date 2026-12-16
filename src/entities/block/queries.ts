/**
 * Block list query (S3).
 *
 * Read-only: block/unblock mutations stay in `entities/user` so the canonical
 * relationship cache flips feed/profile surfaces too.
 */

import { useQuery } from "@tanstack/react-query";

import { queryKeys } from "@/shared/query";

import { fetchBlockedUsers } from "./api";

export type QueryFetchOptions = {
  fetchImpl?: typeof fetch;
};

export function useBlockedUsers(opts: QueryFetchOptions = {}) {
  return useQuery({
    queryKey: queryKeys.blocks(),
    queryFn: () => fetchBlockedUsers(opts),
    staleTime: 30_000,
  });
}

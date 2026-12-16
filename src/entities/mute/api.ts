/**
 * Mute list remote API (S3).
 *
 * Calls shared `client` and validates via `parseMutedUsers`.
 * No caching here; only `queries.ts` owns the list key.
 */

import { client } from "@/shared/api";
import { endpoints } from "@/shared/api/endpoints";

import type { MutedUser } from "./model";
import { parseMutedUsers } from "./schema";

export type FetchOptions = {
  fetchImpl?: typeof fetch;
};

/** GET `/mutes` → display snapshots (bad entries skipped). */
export async function fetchMutedUsers(
  opts: FetchOptions = {},
): Promise<MutedUser[]> {
  const data = await client.get<unknown>(endpoints.mutes(), {
    fetchImpl: opts.fetchImpl,
  });
  return parseMutedUsers(data);
}

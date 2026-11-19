/**
 * Block list remote API (S3).
 *
 * Calls shared `client` and validates via `parseBlockedUsers`.
 * No caching here; only `queries.ts` owns the list key.
 */

import { client } from "@/shared/api";
import { endpoints } from "@/shared/api/endpoints";

import type { BlockedUser } from "./model";
import { parseBlockedUsers } from "./schema";

export type FetchOptions = {
  fetchImpl?: typeof fetch;
};

/** GET `/blocks` → display snapshots (bad entries skipped). */
export async function fetchBlockedUsers(
  opts: FetchOptions = {},
): Promise<BlockedUser[]> {
  const data = await client.get<unknown>(endpoints.blocks(), {
    fetchImpl: opts.fetchImpl,
  });
  return parseBlockedUsers(data);
}

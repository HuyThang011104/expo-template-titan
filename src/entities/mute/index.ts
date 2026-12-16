/**
 * Public API for `entities/mute`.
 *
 * Outside code must import from here only — no deep imports.
 * Raw zod schema stays private.
 */

export type { MutedUser } from "./model";
export { parseMutedUsers } from "./schema";
export { fetchMutedUsers, type FetchOptions as MuteFetchOptions } from "./api";
export { useMutedUsers, type QueryFetchOptions as UseMuteOptions } from "./queries";

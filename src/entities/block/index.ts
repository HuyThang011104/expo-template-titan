/**
 * Public API for `entities/block`.
 *
 * Outside code must import from here only — no deep imports.
 * Raw zod schema stays private.
 */

export type { BlockedUser } from "./model";
export { parseBlockedUsers } from "./schema";
export { fetchBlockedUsers, type FetchOptions as BlockFetchOptions } from "./api";
export { useBlockedUsers, type QueryFetchOptions as UseBlockOptions } from "./queries";

/**
 * Tests for the S3 mute list (mock-backed).
 *
 * - Parses `{ items }` snapshots and skips invalid entries.
 * - `fetchMutedUsers` reflects mute/unmute safety actions and stays separate
 *   from the block list.
 */

import { client } from "../../../shared/api";
import { createMockFetch } from "../../../shared/api/mock-handlers";
import { fetchMutedUsers } from "../api";
import { parseMutedUsers } from "../schema";

function fetchImpl() {
  return createMockFetch({ delayMs: 0 });
}

describe("mute list schema", () => {
  it("parses items and skips bad entries", () => {
    expect(
      parseMutedUsers({
        items: [
          { id: "u-feed-3", handle: "mia", displayName: "Mia Chen", avatarUrl: "https://x" },
          { id: "ghost", handle: "", displayName: "Ghost", avatarUrl: null },
        ],
      }),
    ).toEqual([
      { id: "u-feed-3", handle: "mia", displayName: "Mia Chen", avatarUrl: "https://x" },
    ]);
    expect(parseMutedUsers({ items: [] })).toEqual([]);
    expect(parseMutedUsers("nope")).toEqual([]);
  });
});

describe("mute list remote (S3)", () => {
  it("lists muted users after a mute and empties after unmute", async () => {
    const impl = fetchImpl();
    expect(await fetchMutedUsers({ fetchImpl: impl })).toEqual([]);

    await client.post("/users/u-feed-3/mute", {}, { fetchImpl: impl });
    const muted = await fetchMutedUsers({ fetchImpl: impl });
    expect(muted.map((user) => user.id)).toContain("u-feed-3");

    await client.post("/users/u-feed-3/unmute", {}, { fetchImpl: impl });
    expect(await fetchMutedUsers({ fetchImpl: impl })).toEqual([]);
  });
});

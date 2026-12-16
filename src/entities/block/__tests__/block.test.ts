/**
 * Tests for the S3 block list (mock-backed).
 *
 * - Parses `{ items }` snapshots and skips invalid entries.
 * - `fetchBlockedUsers` reflects block/unblock safety actions: the mock list
 *   unions explicit overrides with `ME_ID>target` block pairs, while a
 *   target who blocked me never appears in my list.
 */

import { client } from "../../../shared/api";
import { createMockFetch } from "../../../shared/api/mock-handlers";
import { fetchBlockedUsers } from "../api";
import { parseBlockedUsers } from "../schema";

function fetchImpl() {
  return createMockFetch({ delayMs: 0 });
}

describe("block list schema", () => {
  it("parses items and skips bad entries", () => {
    expect(
      parseBlockedUsers({
        items: [
          { id: "u-feed-4", handle: "noah", displayName: "Noah Kim", avatarUrl: null },
          { id: "", handle: "bad", displayName: "Bad", avatarUrl: null },
        ],
      }),
    ).toEqual([{ id: "u-feed-4", handle: "noah", displayName: "Noah Kim", avatarUrl: null }]);
    expect(parseBlockedUsers({ items: [] })).toEqual([]);
    expect(parseBlockedUsers(null)).toEqual([]);
  });
});

describe("block list remote (S3)", () => {
  it("lists blocked users after a block and empties after unblock", async () => {
    const impl = fetchImpl();
    expect(await fetchBlockedUsers({ fetchImpl: impl })).toEqual([]);

    await client.post("/users/u-feed-4/block", {}, { fetchImpl: impl });
    const blocked = await fetchBlockedUsers({ fetchImpl: impl });
    expect(blocked.map((user) => user.id)).toContain("u-feed-4");
    expect(blocked.find((user) => user.id === "u-feed-4")?.handle).toBe("noah");

    await client.post("/users/u-feed-4/unblock", {}, { fetchImpl: impl });
    expect(await fetchBlockedUsers({ fetchImpl: impl })).toEqual([]);
  });

  it("never lists the viewer or a reverse-block fixture", async () => {
    const impl = fetchImpl();
    const blocked = await fetchBlockedUsers({ fetchImpl: impl });
    // `u-feed-6` blocked the viewer (reverse direction) — not my block.
    expect(blocked.map((user) => user.id)).not.toContain("u-feed-6");
    expect(blocked.map((user) => user.id)).not.toContain("u-1");
  });
});

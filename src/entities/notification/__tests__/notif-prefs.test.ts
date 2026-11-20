/**
 * Tests for G2.3 notification prefs (mock-backed, S4 expansion).
 *
 * - Defaults are all-on; parse rejects bad shapes without throwing.
 * - `like` off hides `like` notices but `follow` notices stay (acceptance).
 * - Push master off keeps granular values; quiet hours round-trips.
 * - Validation errors throw before any network call; failures roll back.
 */

import { createMockFetch } from "../../../shared/api/mock-handlers";
import { createQueryClient } from "../../../shared/query/query-client";
import { fetchNotificationsPageWire } from "../api";
import { fetchNotifPrefs, updateNotifPrefsRemote } from "../api-prefs";
import { getNotifPrefs, updateNotifPref, updateQuietHours } from "../prefs-cache";
import { DEFAULT_NOTIF_PREFS, DEFAULT_QUIET_HOURS } from "../prefs";
import { parseNotifPrefs, parseUpdateNotifPrefsInput } from "../prefs-schema";

function remoteFor(fetchImpl: typeof fetch) {
  return {
    fetch: () => fetchNotifPrefs({ fetchImpl }),
    update: (patch: Parameters<typeof updateNotifPrefsRemote>[0]) =>
      updateNotifPrefsRemote(patch, { fetchImpl }),
  };
}

async function allKinds(fetchImpl: typeof fetch): Promise<string[]> {
  const kinds: string[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 5; page++) {
    const wire = await fetchNotificationsPageWire(cursor, { fetchImpl });
    if (!wire) break;
    for (const item of wire.items) {
      if (item !== null && typeof item === "object" && "kind" in item) {
        kinds.push(String((item as { kind: unknown }).kind));
      }
    }
    cursor = wire.nextCursor;
    if (!cursor) break;
  }
  return kinds;
}

describe("notif prefs schema", () => {
  it("accepts a full prefs object and rejects partial shapes", () => {
    expect(parseNotifPrefs({ ...DEFAULT_NOTIF_PREFS })).toEqual(DEFAULT_NOTIF_PREFS);
    expect(parseNotifPrefs({ like: true })).toBeNull();
    expect(parseNotifPrefs(null)).toBeNull();
    expect(
      parseNotifPrefs({ ...DEFAULT_NOTIF_PREFS, quietHours: { enabled: true } }),
    ).toBeNull();
  });

  it("accepts a one-key patch, quiet hours, and rejects empty input", () => {
    expect(parseUpdateNotifPrefsInput({ like: false })).toEqual({ like: false });
    expect(parseUpdateNotifPrefsInput({ pushMaster: false })).toEqual({
      pushMaster: false,
    });
    expect(
      parseUpdateNotifPrefsInput({
        quietHours: { enabled: true, start: "23:00", end: "08:00" },
      }),
    ).toEqual({ quietHours: { enabled: true, start: "23:00", end: "08:00" } });
    expect(parseUpdateNotifPrefsInput({})).toBeNull();
    expect(parseUpdateNotifPrefsInput({ like: "no" })).toBeNull();
    expect(
      parseUpdateNotifPrefsInput({
        quietHours: { enabled: true, start: "9:00", end: "08:00" },
      }),
    ).toBeNull();
  });
});

describe("notif prefs cache (G2.3 acceptance)", () => {
  it("defaults to all-on and like-off keeps follow notices", async () => {
    const qc = createQueryClient();
    const fetchImpl = createMockFetch({ delayMs: 0 });
    const remote = remoteFor(fetchImpl);

    expect(getNotifPrefs(qc)).toEqual(DEFAULT_NOTIF_PREFS);
    const fetched = await remote.fetch();
    expect(fetched).toEqual(DEFAULT_NOTIF_PREFS);

    await updateNotifPref(qc, "like", false, { updateRemote: remote.update });
    expect(getNotifPrefs(qc).like).toBe(false);

    const kinds = await allKinds(fetchImpl);
    expect(kinds.length).toBeGreaterThan(0);
    expect(kinds).not.toContain("like");
    expect(kinds).toContain("follow");

    // Restore for later tests in this file (mock state is per-file).
    await updateNotifPref(qc, "like", true, { updateRemote: remote.update });
    expect(getNotifPrefs(qc).like).toBe(true);
  });

  it("S4: new kind toggles and quiet hours round-trip through the mock", async () => {
    const qc = createQueryClient();
    const fetchImpl = createMockFetch({ delayMs: 0 });
    const remote = remoteFor(fetchImpl);

    await updateNotifPref(qc, "followRequest", false, { updateRemote: remote.update });
    await updateNotifPref(qc, "reels", false, { updateRemote: remote.update });
    await updateNotifPref(qc, "live", false, { updateRemote: remote.update });
    await updateNotifPref(qc, "previewInApp", false, { updateRemote: remote.update });

    const nextQuiet = { enabled: true, start: "23:00", end: "08:00" };
    await updateQuietHours(qc, nextQuiet, { updateRemote: remote.update });

    const fetched = await remote.fetch();
    expect(fetched).not.toBeNull();
    expect(fetched?.followRequest).toBe(false);
    expect(fetched?.reels).toBe(false);
    expect(fetched?.live).toBe(false);
    expect(fetched?.previewInApp).toBe(false);
    expect(fetched?.quietHours).toEqual(nextQuiet);

    // Restore so other files (separate module state) stay deterministic anyway.
    await updateNotifPref(qc, "followRequest", true, { updateRemote: remote.update });
    await updateNotifPref(qc, "reels", true, { updateRemote: remote.update });
    await updateNotifPref(qc, "live", true, { updateRemote: remote.update });
    await updateNotifPref(qc, "previewInApp", true, { updateRemote: remote.update });
    await updateQuietHours(qc, DEFAULT_QUIET_HOURS, { updateRemote: remote.update });
  });

  it("S4: push master off keeps granular values", async () => {
    const qc = createQueryClient();
    const fetchImpl = createMockFetch({ delayMs: 0 });
    const remote = remoteFor(fetchImpl);

    await updateNotifPref(qc, "like", false, { updateRemote: remote.update });
    await updateNotifPref(qc, "pushMaster", false, { updateRemote: remote.update });

    const fetched = await remote.fetch();
    expect(fetched?.pushMaster).toBe(false);
    expect(fetched?.like).toBe(false);

    await updateNotifPref(qc, "pushMaster", true, { updateRemote: remote.update });
    await updateNotifPref(qc, "like", true, { updateRemote: remote.update });
  });

  it("throws on invalid input without calling the server", async () => {
    const qc = createQueryClient();
    let calls = 0;
    const counting = async (patch: Parameters<typeof updateNotifPrefsRemote>[0]) => {
      calls += 1;
      return updateNotifPrefsRemote(patch, { fetchImpl: createMockFetch({ delayMs: 0 }) });
    };
    // Forced through the validator via a bad key type.
    await expect(
      updateNotifPref(qc, "like", "yes" as unknown as boolean, { updateRemote: counting }),
    ).rejects.toThrow();
    await expect(
      updateQuietHours(
        qc,
        { enabled: true, start: "9:00", end: "08:00" },
        { updateRemote: counting },
      ),
    ).rejects.toThrow();
    expect(calls).toBe(0);
  });

  it("rolls back when the server rejects", async () => {
    const qc = createQueryClient();
    const before = getNotifPrefs(qc);
    await expect(
      updateNotifPref(qc, "like", false, { updateRemote: async () => null }),
    ).rejects.toThrow();
    expect(getNotifPrefs(qc)).toEqual(before);

    const quietBefore = getNotifPrefs(qc).quietHours;
    await expect(
      updateQuietHours(
        qc,
        { enabled: true, start: "23:00", end: "08:00" },
        { updateRemote: async () => null },
      ),
    ).rejects.toThrow();
    expect(getNotifPrefs(qc).quietHours).toEqual(quietBefore);
  });
});

/**
 * Tests for S6 storage flows (mock-backed).
 *
 * - Playback prefs get/put round-trip; unknown keys and wrong types 400.
 * - Usage shows mock MB; clearing the cache zeroes `cacheBytes`.
 * - Schema rejects bad shapes; `formatStorageBytes` formats units.
 */

import {
  clearCacheRemote,
  fetchStoragePrefs,
  fetchStorageUsage,
  updateStoragePrefsRemote,
} from "../api";
import { formatStorageBytes } from "../model";
import { parseStoragePlaybackPrefs, parseStorageUsage, parseUpdateStoragePrefsInput } from "../schema";
import { createMockFetch } from "../../../shared/api/mock-handlers";

function fetchImpl() {
  return createMockFetch({ delayMs: 0 });
}

describe("storage schema", () => {
  it("parses prefs, patches, and usage leniently", () => {
    expect(
      parseStoragePlaybackPrefs({ autoplay: "wifi", hdUpload: false, dataSaver: false }),
    ).toEqual({ autoplay: "wifi", hdUpload: false, dataSaver: false });
    expect(parseStoragePlaybackPrefs({ autoplay: "sometimes" })).toBeNull();
    expect(parseUpdateStoragePrefsInput({ dataSaver: true })).toEqual({ dataSaver: true });
    expect(parseUpdateStoragePrefsInput({})).toBeNull();
    expect(parseUpdateStoragePrefsInput({ hdUpload: "yes" })).toBeNull();
    expect(parseUpdateStoragePrefsInput({ theme: "dark" })).toBeNull();
    expect(parseStorageUsage({ cacheBytes: 10, mediaBytes: 20 })).toEqual({
      cacheBytes: 10,
      mediaBytes: 20,
    });
    expect(parseStorageUsage({ cacheBytes: -1, mediaBytes: 0 })).toBeNull();
  });

  it("formats byte counts", () => {
    expect(formatStorageBytes(0)).toBe("0 B");
    expect(formatStorageBytes(512)).toBe("512 B");
    expect(formatStorageBytes(134_637_158)).toBe("128.4 MB");
    expect(formatStorageBytes(Number.NaN)).toBe("—");
  });
});

describe("storage remotes (S6)", () => {
  it("prefs round-trip through the mock", async () => {
    const impl = fetchImpl();
    const initial = await fetchStoragePrefs({ fetchImpl: impl });
    expect(initial).toEqual({ autoplay: "wifi", hdUpload: false, dataSaver: false });

    const updated = await updateStoragePrefsRemote(
      { autoplay: "never", hdUpload: true },
      { fetchImpl: impl },
    );
    expect(updated).toEqual({ autoplay: "never", hdUpload: true, dataSaver: false });

    // Restore defaults for order-independence (mock state is module-level).
    const restored = await updateStoragePrefsRemote(
      { autoplay: "wifi", hdUpload: false },
      { fetchImpl: impl },
    );
    expect(restored).toEqual({ autoplay: "wifi", hdUpload: false, dataSaver: false });
  });

  it("data saver flips independently", async () => {
    const impl = fetchImpl();
    const updated = await updateStoragePrefsRemote({ dataSaver: true }, { fetchImpl: impl });
    expect(updated?.dataSaver).toBe(true);
    const restored = await updateStoragePrefsRemote({ dataSaver: false }, { fetchImpl: impl });
    expect(restored?.dataSaver).toBe(false);
  });

  it("rejects bad patches at the wire level", async () => {
    const impl = fetchImpl();
    await expect(
      updateStoragePrefsRemote({ autoplay: "sometimes" } as never, { fetchImpl: impl }),
    ).rejects.toThrow();
    await expect(
      updateStoragePrefsRemote({ hdUpload: "yes" } as never, { fetchImpl: impl }),
    ).rejects.toThrow();
  });

  it("usage shows mock MB and clear zeroes the cache", async () => {
    const impl = fetchImpl();
    const usage = await fetchStorageUsage({ fetchImpl: impl });
    expect(usage?.cacheBytes).toBeGreaterThan(0);
    expect(usage ? formatStorageBytes(usage.cacheBytes) : "").toContain("MB");

    const cleared = await clearCacheRemote({ fetchImpl: impl });
    expect(cleared?.cacheBytes).toBe(0);

    const after = await fetchStorageUsage({ fetchImpl: impl });
    expect(after?.cacheBytes).toBe(0);
  });
});

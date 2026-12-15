import { canRemountPlayer, msUntilVideoRefresh } from "../reels-resilience";

describe("msUntilVideoRefresh", () => {
  const now = Date.parse("2026-09-09T10:00:00.000Z");

  it("schedules once shortly before expiry (inside the 10min window)", () => {
    const expiresAt = new Date(now + 8 * 60_000).toISOString();
    expect(msUntilVideoRefresh(expiresAt, now)).toBe(3 * 60_000);
  });

  it("returns null when already past the skew or unparsable", () => {
    expect(msUntilVideoRefresh(new Date(now + 60_000).toISOString(), now)).toBeNull();
    expect(msUntilVideoRefresh(new Date(now - 60_000).toISOString(), now)).toBeNull();
    expect(msUntilVideoRefresh(null, now)).toBeNull();
    expect(msUntilVideoRefresh("not-a-date", now)).toBeNull();
  });

  it("returns null when expiry is too far out (no stray timer)", () => {
    expect(msUntilVideoRefresh(new Date(now + 60 * 60_000).toISOString(), now)).toBeNull();
  });
});

describe("canRemountPlayer", () => {
  it("allows two silent remounts, then holds the manual Retry", () => {
    expect(canRemountPlayer(0)).toBe(true);
    expect(canRemountPlayer(1)).toBe(true);
    expect(canRemountPlayer(2)).toBe(false);
    expect(canRemountPlayer(3)).toBe(false);
  });
});

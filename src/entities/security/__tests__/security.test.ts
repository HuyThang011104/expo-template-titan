/**
 * Tests for S2 security flows (mock-backed).
 *
 * - 2FA full cycle: status off → enable (setup payload) → wrong code 400 →
 *   "123456" ok → status on → disable → status off.
 * - Confirm without a pending enrollment 400s.
 * - Login alerts get/put round-trip; non-boolean 400s at the wire level.
 */

import { createMockFetch } from "../../../shared/api/mock-handlers";
import {
  confirmTwoFactorRemote,
  disableTwoFactorRemote,
  enableTwoFactorRemote,
  fetchLoginAlerts,
  fetchTwoFactorStatus,
  updateLoginAlertsRemote,
} from "../api";
import { parseLoginAlerts, parseTwoFactorSetup, parseTwoFactorStatus } from "../schema";

function fetchImpl() {
  return createMockFetch({ delayMs: 0 });
}

describe("security schema", () => {
  it("parses status/setup/alerts leniently", () => {
    expect(parseTwoFactorStatus({ enabled: true })).toEqual({ enabled: true });
    expect(parseTwoFactorStatus({ enabled: "yes" })).toBeNull();
    expect(parseTwoFactorSetup({ secret: "s", otpauthUrl: "otpauth://x" })).toEqual({
      secret: "s",
      otpauthUrl: "otpauth://x",
    });
    expect(parseTwoFactorSetup({ secret: "" })).toBeNull();
    expect(parseLoginAlerts({ enabled: false })).toEqual({ enabled: false });
    expect(parseLoginAlerts(null)).toBeNull();
  });
});

describe("security remotes (S2)", () => {
  it("runs the 2FA enroll → confirm → disable cycle", async () => {
    const impl = fetchImpl();
    expect(await fetchTwoFactorStatus({ fetchImpl: impl })).toEqual({ enabled: false });

    const setup = await enableTwoFactorRemote({ fetchImpl: impl });
    expect(setup?.secret).toBe("MOCK2FASECRETABCD");
    expect(setup?.otpauthUrl).toContain("otpauth://");

    // Still off until confirmed; wrong code 400s.
    expect(await fetchTwoFactorStatus({ fetchImpl: impl })).toEqual({ enabled: false });
    await expect(confirmTwoFactorRemote("000000", { fetchImpl: impl })).rejects.toThrow();

    expect(await confirmTwoFactorRemote("123456", { fetchImpl: impl })).toBe(true);
    expect(await fetchTwoFactorStatus({ fetchImpl: impl })).toEqual({ enabled: true });

    expect(await disableTwoFactorRemote({ fetchImpl: impl })).toBe(true);
    expect(await fetchTwoFactorStatus({ fetchImpl: impl })).toEqual({ enabled: false });
  });

  it("rejects confirm with no pending enrollment", async () => {
    // Order-independent: the store starts with no pending secret, and the
    // cycle test consumes its own, so a bare confirm always 400s.
    await expect(confirmTwoFactorRemote("123456", { fetchImpl: fetchImpl() })).rejects.toThrow();
  });

  it("round-trips login alerts", async () => {
    const impl = fetchImpl();
    expect(await fetchLoginAlerts({ fetchImpl: impl })).toEqual({ enabled: true });
    expect(await updateLoginAlertsRemote(false, { fetchImpl: impl })).toEqual({
      enabled: false,
    });
    expect(await fetchLoginAlerts({ fetchImpl: impl })).toEqual({ enabled: false });
    expect(await updateLoginAlertsRemote(true, { fetchImpl: impl })).toEqual({
      enabled: true,
    });
  });
});

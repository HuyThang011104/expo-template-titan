/**
 * Security remote API (S2).
 *
 * Calls shared `client` and validates via the entity parsers.
 * No caching here; only `queries.ts` invalidates.
 * Mock transport answers in `shared/api/mock-handlers.ts` (2FA code "123456").
 */

import { client } from "@/shared/api";
import { endpoints } from "@/shared/api/endpoints";

import type { LoginAlerts, TwoFactorSetup, TwoFactorStatus } from "./model";
import { parseLoginAlerts, parseTwoFactorSetup, parseTwoFactorStatus } from "./schema";

export type FetchOptions = {
  fetchImpl?: typeof fetch;
};

/** GET `/auth/2fa/status` → `{ enabled }`. */
export async function fetchTwoFactorStatus(
  opts: FetchOptions = {},
): Promise<TwoFactorStatus | null> {
  const data = await client.get<unknown>(endpoints.twoFactorStatus(), {
    fetchImpl: opts.fetchImpl,
  });
  return parseTwoFactorStatus(data);
}

/** POST `/auth/2fa/enable` → setup payload (does not enable yet). */
export async function enableTwoFactorRemote(
  opts: FetchOptions = {},
): Promise<TwoFactorSetup | null> {
  const data = await client.post<unknown>(endpoints.twoFactorEnable(), {}, {
    fetchImpl: opts.fetchImpl,
  });
  return parseTwoFactorSetup(data);
}

/**
 * POST `/auth/2fa/confirm { code }` → `true` on `{ ok: true }`.
 * Throws on transport/HTTP errors (400 = wrong code / no pending enrollment).
 */
export async function confirmTwoFactorRemote(
  code: string,
  opts: FetchOptions = {},
): Promise<boolean> {
  const data = await client.post<unknown>(
    endpoints.twoFactorConfirm(),
    { code },
    { fetchImpl: opts.fetchImpl },
  );
  return (
    data !== null &&
    typeof data === "object" &&
    (data as Record<string, unknown>)["ok"] === true
  );
}

/** POST `/auth/2fa/disable` → `true` on `{ ok: true }`. */
export async function disableTwoFactorRemote(
  opts: FetchOptions = {},
): Promise<boolean> {
  const data = await client.post<unknown>(endpoints.twoFactorDisable(), {}, {
    fetchImpl: opts.fetchImpl,
  });
  return (
    data !== null &&
    typeof data === "object" &&
    (data as Record<string, unknown>)["ok"] === true
  );
}

/** GET `/auth/login-alerts` → `{ enabled }`. */
export async function fetchLoginAlerts(
  opts: FetchOptions = {},
): Promise<LoginAlerts | null> {
  const data = await client.get<unknown>(endpoints.loginAlerts(), {
    fetchImpl: opts.fetchImpl,
  });
  return parseLoginAlerts(data);
}

/**
 * PUT `/auth/login-alerts { enabled }` → `{ enabled }`.
 * Throws on transport/HTTP errors (400 = non-boolean).
 */
export async function updateLoginAlertsRemote(
  enabled: boolean,
  opts: FetchOptions = {},
): Promise<LoginAlerts | null> {
  const data = await client.put<unknown>(
    endpoints.loginAlerts(),
    { enabled },
    { fetchImpl: opts.fetchImpl },
  );
  return parseLoginAlerts(data);
}

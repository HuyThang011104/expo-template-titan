/**
 * Public API for `entities/security`.
 *
 * Outside code must import from here only — no deep imports.
 * Does not export: raw schemas.
 */

export type { LoginAlerts, TwoFactorSetup, TwoFactorStatus } from "./model";
export { parseLoginAlerts, parseTwoFactorSetup, parseTwoFactorStatus } from "./schema";
export {
  confirmTwoFactorRemote,
  disableTwoFactorRemote,
  enableTwoFactorRemote,
  fetchLoginAlerts,
  fetchTwoFactorStatus,
  updateLoginAlertsRemote,
  type FetchOptions as SecurityFetchOptions,
} from "./api";
export {
  useConfirmTwoFactor,
  useDisableTwoFactor,
  useEnableTwoFactor,
  useLoginAlerts,
  useTwoFactorStatus,
  useUpdateLoginAlerts,
  type QueryFetchOptions as UseSecurityOptions,
} from "./queries";

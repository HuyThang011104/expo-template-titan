/**
 * Settings analytics stub (G2.3).
 *
 * Logs in dev only with no network calls; signature stays for later wiring.
 */

import { logger } from "@/shared/observability/logger";

export function logSettingsOpen(): void {
  logger.debug("[settings] open hub");
}

export function logNotifSettingsOpen(): void {
  logger.debug("[settings] open notifications");
}

export function logAppearanceOpen(): void {
  logger.debug("[settings] open appearance");
}

export function logStorageOpen(): void {
  logger.debug("[settings] open storage");
}

export function logSupportOpen(): void {
  logger.debug("[settings] open support");
}

export function logPrivacySettingsOpen(): void {
  logger.debug("[settings] open privacy");
}

export function logPrivacyBlockedOpen(): void {
  logger.debug("[settings] open privacy blocked");
}

export function logAccountSettingsOpen(): void {
  logger.debug("[settings] open account");
}

export function logAccountSecurityOpen(): void {
  logger.debug("[settings] open account security");
}

export function logSessionsOpen(): void {
  logger.debug("[settings] open sessions");
}

export function logPersonalInfoOpen(): void {
  logger.debug("[settings] open personal info");
}

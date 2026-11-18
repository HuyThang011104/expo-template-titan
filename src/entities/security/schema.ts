/**
 * Security zod schema (S2).
 *
 * Only place allowed to `import zod` at the entity layer.
 * `safeParse` failure → `logger.warn` + `null`, no throw.
 */

import { z } from "zod";

import { logger } from "@/shared/observability/logger";

import type { LoginAlerts, TwoFactorSetup, TwoFactorStatus } from "./model";

const twoFactorStatusSchema = z.object({
  enabled: z.boolean(),
});

/** Parse `unknown` → `TwoFactorStatus | null`. */
export function parseTwoFactorStatus(data: unknown): TwoFactorStatus | null {
  const result = twoFactorStatusSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", { entity: "security-2fa-status" });
  return null;
}

const twoFactorSetupSchema = z.object({
  secret: z.string().min(1),
  otpauthUrl: z.string().min(1),
});

/** Parse `unknown` → `TwoFactorSetup | null`. */
export function parseTwoFactorSetup(data: unknown): TwoFactorSetup | null {
  const result = twoFactorSetupSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", { entity: "security-2fa-setup" });
  return null;
}

const loginAlertsSchema = z.object({
  enabled: z.boolean(),
});

/** Parse `unknown` → `LoginAlerts | null`. */
export function parseLoginAlerts(data: unknown): LoginAlerts | null {
  const result = loginAlertsSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", { entity: "security-login-alerts" });
  return null;
}

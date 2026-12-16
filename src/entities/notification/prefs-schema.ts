/**
 * Notification preferences zod schema (G2.3, S4 expansion).
 *
 * Only place allowed to `import zod` for prefs.
 * `safeParse` failure → `logger.warn` + `null`, no throw.
 */

import { z } from "zod";

import { logger } from "@/shared/observability/logger";

import type { NotifPrefs } from "./prefs";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected HH:MM");

export const quietHoursSchema = z.object({
  enabled: z.boolean(),
  start: hhmm,
  end: hhmm,
});

export const notifPrefsSchema = z.object({
  pushMaster: z.boolean(),
  like: z.boolean(),
  follow: z.boolean(),
  comment: z.boolean(),
  mention: z.boolean(),
  message: z.boolean(),
  followRequest: z.boolean(),
  reels: z.boolean(),
  live: z.boolean(),
  previewInApp: z.boolean(),
  quietHours: quietHoursSchema,
});

/** Parse `unknown` → `NotifPrefs | null`. */
export function parseNotifPrefs(data: unknown): NotifPrefs | null {
  const result = notifPrefsSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", { entity: "notif-prefs" });
  return null;
}

export const updateNotifPrefsInputSchema = z
  .object({
    pushMaster: z.boolean().optional(),
    like: z.boolean().optional(),
    follow: z.boolean().optional(),
    comment: z.boolean().optional(),
    mention: z.boolean().optional(),
    message: z.boolean().optional(),
    followRequest: z.boolean().optional(),
    reels: z.boolean().optional(),
    live: z.boolean().optional(),
    previewInApp: z.boolean().optional(),
    quietHours: quietHoursSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: "Empty prefs patch" });

export type UpdateNotifPrefsInput = z.infer<typeof updateNotifPrefsInputSchema>;

/** Parse a partial prefs patch (at least one key) → input or `null`. */
export function parseUpdateNotifPrefsInput(data: unknown): UpdateNotifPrefsInput | null {
  const result = updateNotifPrefsInputSchema.safeParse(data);
  if (!result.success) {
    logger.warn("[entity] schema parse failed", { entity: "notif-prefs-input" });
    return null;
  }
  return result.data;
}

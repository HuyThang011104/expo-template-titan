/**
 * Storage zod schema (S6).
 *
 * Only place allowed to `import zod` at the entity layer.
 * `safeParse` failure → `logger.warn` + `null`, no throw.
 */

import { z } from "zod";

import { logger } from "@/shared/observability/logger";

import type { StoragePlaybackPrefs, StorageUsage } from "./model";

const autoplaySchema = z.enum(["never", "wifi", "always"]);

const storagePlaybackPrefsSchema = z.object({
  autoplay: autoplaySchema,
  hdUpload: z.boolean(),
  dataSaver: z.boolean(),
});

/** Parse `unknown` → `StoragePlaybackPrefs | null`. */
export function parseStoragePlaybackPrefs(data: unknown): StoragePlaybackPrefs | null {
  const result = storagePlaybackPrefsSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", { entity: "storage-prefs" });
  return null;
}

const updateStoragePrefsInputSchema = z
  .object({
    autoplay: autoplaySchema.optional(),
    hdUpload: z.boolean().optional(),
    dataSaver: z.boolean().optional(),
  })
  .strict();

export type UpdateStoragePrefsInput = Partial<StoragePlaybackPrefs>;

/** Parse a partial prefs patch; `null` when empty or invalid (no network). */
export function parseUpdateStoragePrefsInput(data: unknown): UpdateStoragePrefsInput | null {
  const result = updateStoragePrefsInputSchema.safeParse(data);
  if (!result.success) {
    logger.warn("[entity] schema parse failed", { entity: "storage-prefs-input" });
    return null;
  }
  if (Object.keys(result.data).length === 0) return null;
  return result.data;
}

const storageUsageSchema = z.object({
  cacheBytes: z.number().int().nonnegative(),
  mediaBytes: z.number().int().nonnegative(),
});

/** Parse `unknown` → `StorageUsage | null`. */
export function parseStorageUsage(data: unknown): StorageUsage | null {
  const result = storageUsageSchema.safeParse(data);
  if (result.success) return result.data;
  logger.warn("[entity] schema parse failed", { entity: "storage-usage" });
  return null;
}

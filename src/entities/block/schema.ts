/**
 * Block list zod schema (S3).
 *
 * Accepts `{ items: [...] }` or a bare array; invalid entries are skipped.
 */

import { z } from "zod";

import { logger } from "@/shared/observability/logger";

import type { BlockedUser } from "./model";

const blockedUserSchema = z.object({
  id: z.string().min(1),
  handle: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.string().url().nullable(),
});

/** Parse `unknown` → `BlockedUser[]` (never throws). */
export function parseBlockedUsers(data: unknown): BlockedUser[] {
  const raw =
    data !== null && typeof data === "object" && "items" in data
      ? (data as { items: unknown }).items
      : data;
  if (!Array.isArray(raw)) {
    logger.warn("[entity] schema parse failed", { entity: "blocks" });
    return [];
  }
  const out: BlockedUser[] = [];
  for (const entry of raw) {
    const result = blockedUserSchema.safeParse(entry);
    if (result.success) out.push(result.data);
    else logger.warn("[entity] schema parse failed", { entity: "block" });
  }
  return out;
}

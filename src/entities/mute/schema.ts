/**
 * Mute list zod schema (S3).
 *
 * Accepts `{ items: [...] }` or a bare array; invalid entries are skipped.
 */

import { z } from "zod";

import { logger } from "@/shared/observability/logger";

import type { MutedUser } from "./model";

const mutedUserSchema = z.object({
  id: z.string().min(1),
  handle: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.string().url().nullable(),
});

/** Parse `unknown` → `MutedUser[]` (never throws). */
export function parseMutedUsers(data: unknown): MutedUser[] {
  const raw =
    data !== null && typeof data === "object" && "items" in data
      ? (data as { items: unknown }).items
      : data;
  if (!Array.isArray(raw)) {
    logger.warn("[entity] schema parse failed", { entity: "mutes" });
    return [];
  }
  const out: MutedUser[] = [];
  for (const entry of raw) {
    const result = mutedUserSchema.safeParse(entry);
    if (result.success) out.push(result.data);
    else logger.warn("[entity] schema parse failed", { entity: "mute" });
  }
  return out;
}

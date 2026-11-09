/**
 * Runs the draft cleanup sweep at most once per user per day (spec §9.6).
 * Mounted once at app scope; never blocks first paint, never throws.
 */

import { useEffect } from "react";
import { Paths } from "expo-file-system";

import { useMe } from "@/entities/user";
import { useSession } from "@/shared/auth";
import { logger } from "@/shared/observability/logger";
import { loadDraft, saveDraft } from "@/shared/storage/db/drafts";

import { cleanupVideoFiles } from "../lib/cleanup";
import { expoCleanupFileSystem } from "../lib/cleanup-expo";
import { createVideoDraftStore, expoDraftFileSystem } from "../lib/draft-store";
import { buildUserKey } from "../lib/paths";

const DAY_MS = 24 * 3_600_000;

function cleanupKey(userKey: string): string {
  return `videoCleanup.${userKey}`;
}

async function runCleanup(userId: string): Promise<void> {
  const userKey = buildUserKey(userId);
  const key = cleanupKey(userKey);
  const lastRun = await loadDraft(key);
  if (lastRun !== null) {
    const lastMs = Date.parse(lastRun);
    if (Number.isFinite(lastMs) && Date.now() - lastMs < DAY_MS) return;
  }

  // Record the attempt first so a crash mid-sweep cannot loop it on every start.
  await saveDraft(key, new Date().toISOString());

  const store = createVideoDraftStore({
    rootUri: Paths.document.uri,
    fs: expoDraftFileSystem,
    storage: {
      get: loadDraft,
      set: saveDraft,
      remove: async () => undefined,
    },
  });
  const index = await store.listIndex(userId);
  await cleanupVideoFiles({
    rootUri: Paths.document.uri,
    userKey,
    indexedDraftIds: new Set(index.map((entry) => entry.id)),
    now: new Date(),
    fs: expoCleanupFileSystem,
  });
}

export function VideoDraftCleanup() {
  const { session, isLoading } = useSession();
  // `useMe` fetches `/users/me`; keep it unmounted on the auth screens so a
  // logged-out launch never fires an unauthenticated request just to clean up.
  if (isLoading || !session) return null;
  return <VideoDraftCleanupUser />;
}

function VideoDraftCleanupUser(): null {
  const me = useMe();
  const userId = me.data?.id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (cancelled) return;
      try {
        await runCleanup(userId);
      } catch (error) {
        logger.warn("[video-cleanup] sweep failed", {
          message: error instanceof Error ? error.message : "unknown",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return null;
}

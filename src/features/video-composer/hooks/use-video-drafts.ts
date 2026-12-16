/**
 * Drafts list state (VC4.3). Loads the per-user index, probes each draft for a
 * missing source file, and owns delete/delete-all with a reload afterwards.
 */

import { Paths } from "expo-file-system";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  deleteDraft as deleteStoredDraft,
  loadDraft as loadStoredDraft,
  saveDraft as saveStoredDraft,
} from "@/shared/storage/db/drafts";

import {
  createVideoDraftStore,
  expoDraftFileSystem,
  type VideoDraftStore,
} from "../lib/draft-store";
import {
  asVideoComposerError,
  type VideoComposerError,
} from "../lib/errors";
import type { VideoDraftIndexEntry } from "../types";

export type VideoDraftListItem = VideoDraftIndexEntry & {
  sourceMissing: boolean;
  /** Draft schema is newer than this app; keep the files, ask for an update. */
  needsUpdate: boolean;
};

export type UseVideoDraftsOptions = {
  userId: string;
  /** Tests inject a fake store; product code uses the default expo store. */
  store?: VideoDraftStore;
};

export type UseVideoDraftsResult = {
  items: VideoDraftListItem[];
  loading: boolean;
  busy: boolean;
  error: VideoComposerError | null;
  reload: () => Promise<void>;
  remove: (draftId: string) => Promise<void>;
  removeAll: () => Promise<void>;
};

function createDefaultStore(): VideoDraftStore {
  return createVideoDraftStore({
    rootUri: Paths.document.uri,
    fs: expoDraftFileSystem,
    storage: {
      get: loadStoredDraft,
      set: saveStoredDraft,
      remove: deleteStoredDraft,
    },
  });
}

export function useVideoDrafts({
  userId,
  store,
}: UseVideoDraftsOptions): UseVideoDraftsResult {
  const storeRef = useMemo(() => store ?? createDefaultStore(), [store]);
  const [items, setItems] = useState<VideoDraftListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<VideoComposerError | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reload = useCallback(async (): Promise<void> => {
    const index = await storeRef.listIndex(userId);
    const next: VideoDraftListItem[] = [];
    for (const entry of index) {
      let sourceMissing = false;
      let needsUpdate = false;
      try {
        const opened = await storeRef.openDraft(userId, entry.id);
        sourceMissing = opened.sourceMissing;
      } catch (loadFailure) {
        // A future schema must not be presented as missing media, and must
        // never be deleted automatically (spec §9.4).
        const typed = asVideoComposerError(loadFailure, "DRAFT_INVALID");
        needsUpdate = typed.code === "DRAFT_VERSION_UNSUPPORTED";
        sourceMissing = !needsUpdate;
      }
      next.push({ ...entry, sourceMissing, needsUpdate });
    }
    if (mountedRef.current) setItems(next);
  }, [storeRef, userId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Defer state updates out of the synchronous effect body.
      await Promise.resolve();
      if (cancelled) return;
      setLoading(true);
      setError(null);
      try {
        await reload();
      } catch (loadFailure) {
        if (!cancelled) {
          setError(asVideoComposerError(loadFailure, "DRAFT_INVALID"));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const remove = useCallback(
    async (draftId: string): Promise<void> => {
      setBusy(true);
      try {
        await storeRef.deleteDraft(userId, draftId);
        await reload();
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [reload, storeRef, userId],
  );

  const removeAll = useCallback(async (): Promise<void> => {
    setBusy(true);
    try {
      await storeRef.deleteAllDrafts(userId);
      await reload();
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [reload, storeRef, userId]);

  return { items, loading, busy, error, reload, remove, removeAll };
}

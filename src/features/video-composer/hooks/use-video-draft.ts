/**
 * Video draft state + auto-save (VC1.3).
 *
 * RAM is the source of truth while editing. Small edits debounce 400 ms; step
 * changes, app background, and unmount flush immediately. A failed save keeps
 * the in-memory draft and surfaces `saveError` for a banner — it never drops
 * the user's state.
 */

import { Paths } from "expo-file-system";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  deleteDraft as deleteStoredDraft,
  loadDraft as loadStoredDraft,
  saveDraft as saveStoredDraft,
} from "@/shared/storage/db/drafts";

import type { CreateVideoDraftInput } from "../lib/draft-schema";
import {
  createVideoDraftStore,
  expoDraftFileSystem,
  type VideoDraftStore,
} from "../lib/draft-store";
import {
  asVideoComposerError,
  type VideoComposerError,
} from "../lib/errors";
import type { VideoDraft, VideoDraftExport, VideoDraftLastStep } from "../types";

const SAVE_DEBOUNCE_MS = 400;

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

export type CreateVideoDraftStateInput = Omit<
  CreateVideoDraftInput,
  "userId"
>;

export type UseVideoDraftOptions = {
  userId: string;
  draftId?: string;
  /** Tests inject a fake store; product code uses the default expo store. */
  store?: VideoDraftStore;
};

export type UseVideoDraftResult = {
  draft: VideoDraft | null;
  loading: boolean;
  error: VideoComposerError | null;
  saveError: VideoComposerError | null;
  load: (draftId: string) => Promise<VideoDraft>;
  create: (input: CreateVideoDraftStateInput) => Promise<VideoDraft>;
  update: (updater: (draft: VideoDraft) => VideoDraft) => void;
  changeStep: (step: VideoDraftLastStep) => void;
  saveExport: (nextExport: VideoDraftExport | null) => Promise<VideoDraft | null>;
  flush: () => Promise<void>;
  discard: () => Promise<void>;
  clearSaveError: () => void;
};

export function useVideoDraft({
  userId,
  draftId,
  store,
}: UseVideoDraftOptions): UseVideoDraftResult {
  const storeRef = useMemo(
    () => store ?? createDefaultStore(),
    [store],
  );
  const [draft, setDraftState] = useState<VideoDraft | null>(null);
  const [loading, setLoading] = useState(draftId !== undefined);
  const [error, setError] = useState<VideoComposerError | null>(null);
  const [saveError, setSaveError] = useState<VideoComposerError | null>(null);

  const draftRef = useRef<VideoDraft | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const writeNow = useCallback((): Promise<void> => {
    const current = draftRef.current;
    if (!current) return chainRef.current;

    chainRef.current = chainRef.current.then(async () => {
      try {
        await storeRef.saveDraft(current);
        if (mountedRef.current) setSaveError(null);
      } catch (saveFailure) {
        if (mountedRef.current) {
          setSaveError(
            asVideoComposerError(saveFailure, "DRAFT_SAVE_FAILED"),
          );
        }
      }
    });
    return chainRef.current;
  }, [storeRef]);

  const scheduleSave = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void writeNow();
    }, SAVE_DEBOUNCE_MS);
  }, [writeNow]);

  const flush = useCallback(async (): Promise<void> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    await writeNow();
  }, [writeNow]);

  const load = useCallback(
    async (nextDraftId: string): Promise<VideoDraft> => {
      setLoading(true);
      setError(null);
      try {
        const loaded = await storeRef.loadDraft(userId, nextDraftId);
        draftRef.current = loaded;
        setDraftState(loaded);
        return loaded;
      } catch (loadFailure) {
        const typed = asVideoComposerError(loadFailure, "DRAFT_INVALID");
        setError(typed);
        throw typed;
      } finally {
        setLoading(false);
      }
    },
    [storeRef, userId],
  );

  useEffect(() => {
    if (draftId === undefined) return;
    let cancelled = false;

    void (async () => {
      // Defer the first state update; the effect must only reach external
      // systems synchronously (react-hooks/set-state-in-effect).
      await Promise.resolve();
      if (cancelled) return;
      setLoading(true);
      setError(null);

      try {
        const loaded = await storeRef.loadDraft(userId, draftId);
        if (cancelled) return;
        draftRef.current = loaded;
        setDraftState(loaded);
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
  }, [draftId, storeRef, userId]);

  const create = useCallback(
    async (input: CreateVideoDraftStateInput): Promise<VideoDraft> => {
      setError(null);
      const created = await storeRef.createDraft({ ...input, userId });
      draftRef.current = created;
      setDraftState(created);
      return created;
    },
    [storeRef, userId],
  );

  const update = useCallback(
    (updater: (draft: VideoDraft) => VideoDraft) => {
      const current = draftRef.current;
      if (!current) return;
      const next = {
        ...updater(current),
        updatedAt: new Date().toISOString(),
      };
      draftRef.current = next;
      setDraftState(next);
      scheduleSave();
    },
    [scheduleSave],
  );

  const changeStep = useCallback(
    (step: VideoDraftLastStep) => {
      const current = draftRef.current;
      if (!current || current.lastStep === step) return;
      const next = {
        ...current,
        lastStep: step,
        updatedAt: new Date().toISOString(),
      };
      draftRef.current = next;
      setDraftState(next);
      void flush();
    },
    [flush],
  );

  const saveExport = useCallback(
    async (nextExport: VideoDraftExport | null): Promise<VideoDraft | null> => {
      const current = draftRef.current;
      if (!current) return null;
      try {
        const saved = await storeRef.saveExport(
          userId,
          current.id,
          nextExport,
        );
        draftRef.current = saved;
        setDraftState(saved);
        setSaveError(null);
        return saved;
      } catch (saveFailure) {
        const typed = asVideoComposerError(saveFailure, "DRAFT_SAVE_FAILED");
        if (mountedRef.current) setSaveError(typed);
        throw typed;
      }
    },
    [storeRef, userId],
  );

  const discard = useCallback(async (): Promise<void> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const current = draftRef.current;
    if (current) {
      await storeRef.deleteDraft(userId, current.id);
    }
    draftRef.current = null;
    setDraftState(null);
  }, [storeRef, userId]);

  const clearSaveError = useCallback(() => setSaveError(null), []);

  // Background/inactive and unmount must not lose the last edit. The unmount
  // path talks to the store directly so it cannot set state after teardown.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") void flush();
    });

    return () => {
      subscription.remove();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const pending = draftRef.current;
      if (pending) {
        chainRef.current = chainRef.current
          .then(() => storeRef.saveDraft(pending))
          .then(() => undefined)
          .catch(() => undefined);
      }
    };
  }, [flush, storeRef]);

  return {
    draft,
    loading,
    error,
    saveError,
    load,
    create,
    update,
    changeStep,
    saveExport,
    flush,
    discard,
    clearSaveError,
  };
}

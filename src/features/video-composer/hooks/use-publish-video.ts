/**
 * Publish-time upload state (VC4.2).
 *
 * Wraps `publishVideoDraft` with:
 * - one upload at a time (`status === "uploading"` disables Post),
 * - app-background abort that keeps the draft and tells the user to return,
 * - `addCreatedPost` on success so feed/detail see the new post instantly.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { addCreatedPost, type Post } from "@/entities/post";
import { ANALYTICS_EVENTS, trackEvent } from "@/shared/analytics";
import { durationBucket } from "../lib/composition";

import {
  publishVideoDraft,
  type PublishError,
  type PublishErrorCode,
} from "../api/publish";
import type { VideoDraft } from "../types";

export type PublishStatus = "idle" | "uploading" | "succeeded" | "failed";

export type UsePublishVideoOptions = {
  draft: VideoDraft | null;
  fetchImpl?: typeof fetch;
  onSuccess?: (post: Post) => void;
  subscribeAppState?: (listener: (state: AppStateStatus) => void) => () => void;
};

export type UsePublishVideoResult = {
  status: PublishStatus;
  error: PublishError | null;
  busy: boolean;
  publish: (exportPath: string, coverPath: string) => Promise<Post | null>;
  reset: () => void;
};

function defaultSubscribeAppState(
  listener: (state: AppStateStatus) => void,
): () => void {
  const subscription = AppState.addEventListener("change", listener);
  return () => subscription.remove();
}

function httpStatusBucket(status: number | null): string {
  if (status === null) return "none";
  if (status === 401) return "401";
  if (status === 403) return "403";
  if (status >= 500) return "5xx";
  if (status >= 400) return "4xx";
  return "other";
}

function elapsedBucket(ms: number): string {
  if (ms < 30_000) return "<30s";
  if (ms < 60_000) return "30–60s";
  if (ms < 120_000) return "60–120s";
  return ">120s";
}

export function usePublishVideo(
  options: UsePublishVideoOptions,
): UsePublishVideoResult {
  const { draft, fetchImpl, onSuccess, subscribeAppState } = options;
  const qc = useQueryClient();

  const [status, setStatus] = useState<PublishStatus>("idle");
  const [error, setError] = useState<PublishError | null>(null);

  const mountedRef = useRef(true);
  const statusRef = useRef<PublishStatus>("idle");
  const abortRef = useRef<AbortController | null>(null);

  const subscribe = useMemo(
    () => subscribeAppState ?? defaultSubscribeAppState,
    [subscribeAppState],
  );

  const applyStatus = useCallback((next: PublishStatus) => {
    statusRef.current = next;
    if (mountedRef.current) setStatus(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const abort = useCallback(() => {
    const controller = abortRef.current;
    if (controller && !controller.signal.aborted) controller.abort();
  }, []);

  useEffect(() => {
    const unsubscribe = subscribe((state) => {
      if (state !== "active") abort();
    });
    return () => {
      unsubscribe();
      abort();
    };
  }, [abort, subscribe]);

  const reset = useCallback(() => {
    if (statusRef.current === "uploading") return;
    applyStatus("idle");
    if (mountedRef.current) setError(null);
  }, [applyStatus]);

  const publish = useCallback(
    async (exportPath: string, coverPath: string): Promise<Post | null> => {
      if (statusRef.current === "uploading") return null;
      if (!draft) return null;

      const durationMs = draft.trim.endMs - draft.trim.startMs;
      const controller = new AbortController();
      abortRef.current = controller;
      applyStatus("uploading");
      if (mountedRef.current) setError(null);
      const startedAt = Date.now();

      trackEvent(ANALYTICS_EVENTS.videoPublishStarted, {
        durationBucket: durationBucket(durationMs),
        source: "draft",
      });

      try {
        const post = await publishVideoDraft({
          draft,
          exportPath,
          coverPath,
          fetchImpl,
          signal: controller.signal,
        });

        addCreatedPost(qc, post);
        applyStatus("succeeded");
        trackEvent(ANALYTICS_EVENTS.videoPublishSucceeded, {
          durationBucket: durationBucket(durationMs),
          uploadElapsedBucket: elapsedBucket(Date.now() - startedAt),
        });
        onSuccess?.(post);
        return post;
      } catch (failure) {
        const typed = failure as PublishError;
        applyStatus("failed");
        if (mountedRef.current) setError(typed);
        trackEvent(ANALYTICS_EVENTS.videoPublishFailed, {
          errorCode:
            (typed.code as PublishErrorCode | undefined) ?? "FAILED",
          httpStatusBucket: httpStatusBucket(typed.httpStatus ?? null),
        });
        return null;
      } finally {
        abortRef.current = null;
      }
    },
    [applyStatus, draft, fetchImpl, onSuccess, qc],
  );

  return {
    status,
    error,
    busy: status === "uploading",
    publish,
    reset,
  };
}

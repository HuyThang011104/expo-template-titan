/**
 * Publish-time upload state (VC4.2, P2).
 *
 * Wraps `publishVideoDraft` with:
 * - one publish at a time (`busy` disables Post),
 * - progress from the resumable upload stages,
 * - app-background abort that keeps the draft checkpoint and tells the user
 *   to return,
 * - `addCreatedPost` on success, or a feed invalidate when the post exists
 *   but the hydrate failed.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { addCreatedPost } from "@/entities/post";
import { ANALYTICS_EVENTS, trackEvent } from "@/shared/analytics";
import { durationBucket } from "../lib/composition";

import {
  isPublishError,
  publishVideoDraft,
  PublishError,
  type PublishErrorCode,
  type PublishResult,
} from "../api/publish";
import type { VideoDraft, VideoDraftUploadPatch } from "../types";

export type PublishStatus =
  | "idle"
  | "preparing"
  | "uploading"
  | "processing"
  | "posting"
  | "succeeded"
  | "failed";

export type UsePublishVideoOptions = {
  draft: VideoDraft | null;
  fetchImpl?: typeof fetch;
  checkpoint?: (patch: VideoDraftUploadPatch) => unknown;
  onSuccess?: (result: PublishResult) => void;
  subscribeAppState?: (
    listener: (state: AppStateStatus) => void,
  ) => () => void;
};

export type UsePublishVideoResult = {
  status: PublishStatus;
  progress: number;
  error: PublishError | null;
  busy: boolean;
  publish: (
    exportPath: string,
    coverPath?: string | null,
  ) => Promise<PublishResult | null>;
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
  const { draft, fetchImpl, checkpoint, onSuccess, subscribeAppState } = options;
  const qc = useQueryClient();

  const [status, setStatus] = useState<PublishStatus>("idle");
  const [progress, setProgress] = useState(0);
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
    if (statusRef.current === "uploading" || statusRef.current === "processing" || statusRef.current === "posting" || statusRef.current === "preparing") return;
    applyStatus("idle");
    if (mountedRef.current) {
      setError(null);
      setProgress(0);
    }
  }, [applyStatus]);

  const publish = useCallback(
    async (
      exportPath: string,
      coverPath?: string | null,
    ): Promise<PublishResult | null> => {
      if (
        statusRef.current === "preparing" ||
        statusRef.current === "uploading" ||
        statusRef.current === "processing" ||
        statusRef.current === "posting"
      ) {
        return null;
      }
      if (!draft) return null;

      const durationMs = draft.trim.endMs - draft.trim.startMs;
      const controller = new AbortController();
      abortRef.current = controller;
      applyStatus("preparing");
      if (mountedRef.current) {
        setError(null);
        setProgress(90);
      }
      const startedAt = Date.now();

      trackEvent(ANALYTICS_EVENTS.videoPublishStarted, {
        durationBucket: durationBucket(durationMs),
        source: "draft",
      });

      try {
        const result = await publishVideoDraft({
          draft,
          exportPath,
          coverPath,
          fetchImpl,
          signal: controller.signal,
          onProgress: (next) => {
            if (!mountedRef.current) return;
            setProgress(Math.min(100, Math.max(0, next.percent)));
            if (next.stage === "cover") applyStatus("preparing");
            else if (next.stage === "upload") applyStatus("uploading");
            else if (next.stage === "processing") applyStatus("processing");
            else applyStatus("posting");
          },
          onCheckpoint: checkpoint,
        });

        if (result.post) {
          addCreatedPost(qc, result.post);
        } else {
          // Create succeeded but hydrate failed: the post exists, so refresh
          // the feed instead of retrying the upload.
          await qc.invalidateQueries({ queryKey: ["feed"] });
        }
        applyStatus("succeeded");
        if (mountedRef.current) setProgress(100);
        trackEvent(ANALYTICS_EVENTS.videoPublishSucceeded, {
          durationBucket: durationBucket(durationMs),
          uploadElapsedBucket: elapsedBucket(Date.now() - startedAt),
        });
        onSuccess?.(result);
        return result;
      } catch (failure) {
        const typed = (
          isPublishError(failure)
            ? failure
            : new PublishError("FAILED", { retryable: true, stage: "post" })
        ) as PublishError;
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
    [applyStatus, checkpoint, draft, fetchImpl, onSuccess, qc],
  );

  return {
    status,
    progress,
    error,
    busy:
      status === "preparing" ||
      status === "uploading" ||
      status === "processing" ||
      status === "posting",
    publish,
    reset,
  };
}

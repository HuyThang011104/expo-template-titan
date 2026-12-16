/**
 * Silent export pipeline (VC1.6, spec §10).
 *
 * One export at a time. Writes `<draftId>.tmp.mp4`, renames on success, then
 * generates the cover from the exported MP4 and moves it next to the draft.
 * Cancel and app-background abort the engine, remove temp files, keep the
 * draft, and never leave a half-written export behind.
 *
 * VC3.3 mixes original/music/voice per the draft; audio encoder options are
 * only set when at least one track is audible. Engine and filesystem are
 * injected so hook tests never touch a real device.
 */

import { requireOptionalNativeModule } from "expo";
import { Directory, File, Paths } from "expo-file-system";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import {
  configureVideoMemory,
  exportVideoComposition,
  getVideoResourceStats,
  type ExportOptions,
  type ExportProfile,
  type FrameDrawer,
  type VideoComposition,
} from "react-native-skia-webgpu-video";

import { ANALYTICS_EVENTS, trackEvent } from "@/shared/analytics";
import { logger } from "@/shared/observability/logger";

import type { VideoDraft, VideoDraftExport } from "../types";
import {
  EXPORT_COVER_MAX_BYTES,
  assertExportFileSize,
  buildComposition,
  buildExportOptions,
  createDrawFrame,
  durationBucket,
  elapsedBucket,
  hasAudibleAudio,
  resolveExportAudio,
  resolveExportSize,
  resolveVideoMemoryBudget,
  sizeBucket,
  toEnginePath,
} from "../lib/composition";
import {
  VideoComposerError,
  isVideoComposerError,
} from "../lib/errors";
import { buildOverlayResources } from "../lib/overlay-assets";
import type { VideoDraftPaths } from "../lib/paths";
import {
  assertStorageFor,
  estimateExportBytes,
} from "../lib/storage-guard";

export type ThumbnailOptions = {
  inputPath: string;
  timeMs: number;
  outputPath: string;
  maxWidth: number;
  maxHeight: number;
  quality: number;
};

export type ThumbnailResult = {
  width: number;
  height: number;
  fileSize: number;
};

export type MediaPipelineLike = {
  generateThumbnail: (options: ThumbnailOptions) => Promise<ThumbnailResult>;
};

export type ExportArguments = ExportOptions & {
  videoComposition: VideoComposition;
  drawFrame: FrameDrawer;
  abortSignal?: AbortSignal;
  onProgress?: (progress: {
    framesCompleted: number;
    nbFrames: number;
  }) => void;
  onProfile?: (profile: ExportProfile) => void;
};

export type ExportEngine = {
  exportVideoComposition: (args: ExportArguments) => Promise<void>;
  configureVideoMemory: (options: { maxBytes: number }) => void;
  getVideoResourceStats: () => {
    budget: { currentBytes: number; maxBytes: number } | null;
  };
};

export type ExportFileSystem = {
  ensureDirectory(uri: string): Promise<void>;
  exists(uri: string): Promise<boolean>;
  deleteFile(uri: string): Promise<void>;
  moveFile(fromUri: string, toUri: string): Promise<void>;
  sizeOf(uri: string): number;
};

export type ExportStatus =
  | "idle"
  | "exporting"
  | "ready"
  | "failed"
  | "cancelled"
  | "interrupted";

export type ExportResult = {
  path: string;
  coverPath: string;
  fileSize: number;
  durationMs: number;
  elapsedMs: number;
};

export type UseExportOptions = {
  draft: VideoDraft | null;
  paths: VideoDraftPaths | null;
  saveExport: (next: VideoDraftExport | null) => Promise<unknown>;
  engine?: ExportEngine;
  fileSystem?: ExportFileSystem;
  mediaPipeline?: MediaPipelineLike | null;
  getAvailableDiskSpace?: () => number;
  totalMemory?: number | null;
  now?: () => Date;
  subscribeAppState?: (listener: (state: AppStateStatus) => void) => () => void;
};

export type UseExportResult = {
  status: ExportStatus;
  progress: number;
  error: VideoComposerError | null;
  result: ExportResult | null;
  busy: boolean;
  /** Resolves with the finished export, or `null` on cancel/failure. */
  start: () => Promise<ExportResult | null>;
  cancel: () => void;
  reset: () => void;
};

const defaultEngine: ExportEngine = {
  exportVideoComposition: (args) => exportVideoComposition(args),
  configureVideoMemory,
  getVideoResourceStats: () => {
    const stats = getVideoResourceStats();
    return {
      budget: stats.budget
        ? {
            currentBytes: stats.budget.currentBytes,
            maxBytes: stats.budget.maxBytes,
          }
        : null,
    };
  },
};

export const expoExportFileSystem: ExportFileSystem = {
  async ensureDirectory(uri) {
    const directory = new Directory(uri);
    if (!directory.exists) {
      directory.create({ intermediates: true, idempotent: true });
    }
  },

  async exists(uri) {
    try {
      return new File(uri).exists;
    } catch {
      return false;
    }
  },

  async deleteFile(uri) {
    const file = new File(uri);
    if (file.exists) file.delete();
  },

  async moveFile(fromUri, toUri) {
    await new File(fromUri).move(new File(toUri), { overwrite: true });
  },

  sizeOf(uri) {
    return new File(uri).size;
  },
};

function defaultMediaPipeline(): MediaPipelineLike | null {
  return requireOptionalNativeModule<MediaPipelineLike>("MediaPipeline");
}

function defaultSubscribeAppState(
  listener: (state: AppStateStatus) => void,
): () => void {
  const subscription = AppState.addEventListener("change", listener);
  return () => subscription.remove();
}

function readAvailableDiskSpace(provider?: () => number): number {
  try {
    return provider ? provider() : Paths.availableDiskSpace;
  } catch {
    return 0;
  }
}

function createAbortError(): Error {
  const error = new Error("Export aborted");
  error.name = "AbortError";
  return error;
}

async function deleteIfExists(
  fs: ExportFileSystem,
  uri: string,
): Promise<void> {
  try {
    if (await fs.exists(uri)) await fs.deleteFile(uri);
  } catch {
    // Best effort; cleanup of unreferenced files also runs at app start.
  }
}

function mapExportFailure(failure: unknown): VideoComposerError {
  if (isVideoComposerError(failure)) return failure;
  const message = failure instanceof Error ? failure.message : "";
  if (/queue|busy/i.test(message)) {
    return new VideoComposerError("EXPORT_BUSY");
  }
  if (/memory|oom|out of memory/i.test(message)) {
    return new VideoComposerError("EXPORT_MEMORY");
  }
  return new VideoComposerError("EXPORT_FAILED");
}

export function useExport(options: UseExportOptions): UseExportResult {
  const {
    draft,
    paths,
    saveExport,
    engine: engineOption,
    fileSystem: fileSystemOption,
    mediaPipeline: mediaPipelineOption,
    getAvailableDiskSpace,
    totalMemory = null,
    now,
    subscribeAppState,
  } = options;

  const engine = useMemo(() => engineOption ?? defaultEngine, [engineOption]);
  const fs = useMemo(
    () => fileSystemOption ?? expoExportFileSystem,
    [fileSystemOption],
  );
  const nowFn = useMemo(() => now ?? (() => new Date()), [now]);

  const [status, setStatus] = useState<ExportStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<VideoComposerError | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);

  const mountedRef = useRef(true);
  const statusRef = useRef<ExportStatus>("idle");
  const abortRef = useRef<AbortController | null>(null);
  const abortReasonRef = useRef<"user" | "background" | null>(null);
  const memoryConfiguredRef = useRef(false);

  const applyStatus = useCallback((next: ExportStatus) => {
    statusRef.current = next;
    if (mountedRef.current) setStatus(next);
  }, []);

  const setProgressSafe = useCallback((next: number) => {
    if (!mountedRef.current) return;
    setProgress(Math.min(1, Math.max(0, next)));
  }, []);

  const setErrorSafe = useCallback((next: VideoComposerError | null) => {
    if (!mountedRef.current) return;
    setError(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const abortWithReason = useCallback(
    (reason: "user" | "background") => {
      if (statusRef.current !== "exporting") return;
      const controller = abortRef.current;
      if (!controller || controller.signal.aborted) return;
      abortReasonRef.current = reason;
      controller.abort();
    },
    [],
  );

  const subscribe = subscribeAppState ?? defaultSubscribeAppState;

  useEffect(() => {
    const unsubscribe = subscribe((state) => {
      if (state !== "active") abortWithReason("background");
    });
    return () => {
      unsubscribe();
      abortWithReason("background");
    };
  }, [subscribe, abortWithReason]);

  const cancel = useCallback(() => {
    abortWithReason("user");
  }, [abortWithReason]);

  const reset = useCallback(() => {
    if (statusRef.current === "exporting") return;
    applyStatus("idle");
    setProgressSafe(0);
    setErrorSafe(null);
    if (mountedRef.current) setResult(null);
  }, [applyStatus, setErrorSafe, setProgressSafe]);

  const start = useCallback(async () => {
    if (statusRef.current === "exporting") {
      setErrorSafe(new VideoComposerError("EXPORT_BUSY"));
      return null;
    }
    if (!draft || !paths) {
      setErrorSafe(new VideoComposerError("EXPORT_FAILED"));
      return null;
    }

    const currentDraft = draft;
    const currentPaths = paths;
    const durationMs = currentDraft.trim.endMs - currentDraft.trim.startMs;

    applyStatus("exporting");
    setErrorSafe(null);
    setProgressSafe(0);
    if (mountedRef.current) setResult(null);

    abortReasonRef.current = null;
    const controller = new AbortController();
    abortRef.current = controller;

    const startedAt = Date.now();
    let stage: "export" | "cover" | "finalize" = "export";
    let exportMoved = false;
    let coverMoved = false;

    trackEvent(ANALYTICS_EVENTS.videoExportStarted, {
      durationBucket: durationBucket(durationMs),
      overlayCount:
        currentDraft.overlays.text.length +
        currentDraft.overlays.stickers.length,
      hasMusic: currentDraft.audio.music !== null,
      hasVoice: currentDraft.audio.voice !== null,
    });

    try {
      if (!memoryConfiguredRef.current) {
        engine.configureVideoMemory({
          maxBytes: resolveVideoMemoryBudget(totalMemory),
        });
        memoryConfiguredRef.current = true;
      }

      const estimate = estimateExportBytes(durationMs);
      assertStorageFor(readAvailableDiskSpace(getAvailableDiskSpace), estimate);

      await fs.ensureDirectory(currentPaths.exportsDirectory);
      await deleteIfExists(fs, currentPaths.exportTmp);
      await deleteIfExists(fs, currentPaths.coverTmp);

      const exportAudio = resolveExportAudio(currentDraft.audio);
      const includeAudio = hasAudibleAudio(exportAudio);
      const composition = buildComposition({
        sourcePath: currentDraft.source.path,
        trim: currentDraft.trim,
        audio: exportAudio,
      });
      // Giữ tỉ lệ gốc: kích thước export bám theo source (upright),
      // cạnh dài tối đa 1920. Nền đen do drawFrame fill đen + fit contain.
      const exportSize = resolveExportSize(
        currentDraft.source.width,
        currentDraft.source.height,
        currentDraft.source.rotationDegrees ?? 0,
      );
      const drawFrame = createDrawFrame(
        currentDraft.fit,
        {
          overlays: currentDraft.overlays,
          resources: buildOverlayResources(
            currentDraft.overlays,
            exportSize.width,
            exportSize.height,
          ),
        },
        currentDraft.source.mirror ?? false,
      );
      // Audio encoder options are set only when a track is actually audible,
      // so an all-zero mix still produces a silent MP4 (spec §8.4).
      const exportOptions = buildExportOptions(
        toEnginePath(currentPaths.exportTmp),
        includeAudio,
        exportSize.width,
        exportSize.height,
      );

      await engine.exportVideoComposition({
        ...exportOptions,
        videoComposition: composition,
        drawFrame,
        abortSignal: controller.signal,
        onProgress: ({ framesCompleted, nbFrames }) => {
          if (nbFrames > 0) {
            setProgressSafe((0.9 * framesCompleted) / nbFrames);
          }
        },
        onProfile: (profile) => {
          logger.debug("[video-export] profile", {
            frames: profile.frames,
            totalMs: profile.totalMs,
            drawMs: profile.drawMs,
            encodeMs: profile.encodeMs,
          });
        },
      });

      if (controller.signal.aborted) throw createAbortError();
      setProgressSafe(0.9);

      const exportFileSize = fs.sizeOf(currentPaths.exportTmp);
      assertExportFileSize(exportFileSize);

      const stats = engine.getVideoResourceStats();
      if (stats.budget && stats.budget.currentBytes > stats.budget.maxBytes) {
        throw new VideoComposerError("EXPORT_MEMORY");
      }

      stage = "cover";
      const pipeline = mediaPipelineOption ?? defaultMediaPipeline();
      if (!pipeline) throw new VideoComposerError("COVER_FAILED");

      const coverTimeMs = Math.min(
        durationMs,
        Math.max(0, currentDraft.cover.timeMs),
      );
      let thumbnail: ThumbnailResult | null = null;
      for (let attempt = 0; attempt < 2 && thumbnail === null; attempt += 1) {
        if (controller.signal.aborted) throw createAbortError();
        try {
          thumbnail = await pipeline.generateThumbnail({
            // Cover comes from the freshly exported MP4, before any rename, so
            // a cover failure cannot damage an older ready export.
            inputPath: toEnginePath(currentPaths.exportTmp),
            timeMs: coverTimeMs,
            outputPath: toEnginePath(currentPaths.coverTmp),
            maxWidth: exportSize.width,
            maxHeight: exportSize.height,
            quality: 0.85,
          });
        } catch {
          thumbnail = null;
        }
      }
      if (thumbnail === null) {
        throw new VideoComposerError("COVER_FAILED");
      }
      if (thumbnail.fileSize > EXPORT_COVER_MAX_BYTES) {
        logger.warn("[video-export] cover exceeds target size", {
          fileSize: thumbnail.fileSize,
        });
      }
      if (controller.signal.aborted) throw createAbortError();
      setProgressSafe(0.95);

      stage = "finalize";
      await fs.moveFile(currentPaths.exportTmp, currentPaths.exportFile);
      exportMoved = true;
      await fs.moveFile(currentPaths.coverTmp, currentPaths.cover);
      coverMoved = true;

      const nextExport: VideoDraftExport = {
        status: "ready",
        path: currentPaths.exportFile,
        width: exportSize.width,
        height: exportSize.height,
        durationMs,
        fileSize: exportFileSize,
        createdAt: nowFn().toISOString(),
        errorCode: null,
      };
      await saveExport(nextExport);

      setProgressSafe(1);
      applyStatus("ready");
      const elapsedMs = Date.now() - startedAt;
      const finished: ExportResult = {
        path: currentPaths.exportFile,
        coverPath: currentPaths.cover,
        fileSize: exportFileSize,
        durationMs,
        elapsedMs,
      };
      if (mountedRef.current) setResult(finished);

      trackEvent(ANALYTICS_EVENTS.videoExportSucceeded, {
        durationBucket: durationBucket(durationMs),
        elapsedBucket: elapsedBucket(elapsedMs),
        outputSizeBucket: sizeBucket(exportFileSize),
      });
      return finished;
    } catch (failure) {
      await deleteIfExists(fs, currentPaths.exportTmp);
      await deleteIfExists(fs, currentPaths.coverTmp);
      if (exportMoved) await deleteIfExists(fs, currentPaths.exportFile);
      if (coverMoved) await deleteIfExists(fs, currentPaths.cover);

      if (controller.signal.aborted) {
        if (abortReasonRef.current === "background") {
          applyStatus("interrupted");
          setErrorSafe(new VideoComposerError("EXPORT_INTERRUPTED"));
        } else {
          applyStatus("cancelled");
          setErrorSafe(new VideoComposerError("EXPORT_CANCELLED"));
          trackEvent(ANALYTICS_EVENTS.videoExportCancelled, {
            durationBucket: durationBucket(durationMs),
          });
        }
      } else {
        const mapped = mapExportFailure(failure);
        applyStatus("failed");
        setErrorSafe(mapped);
        trackEvent(ANALYTICS_EVENTS.videoExportFailed, {
          errorCode: mapped.code,
          stage,
        });
      }
      return null;
    } finally {
      abortRef.current = null;
      abortReasonRef.current = null;
    }
  }, [
    applyStatus,
    draft,
    engine,
    fs,
    getAvailableDiskSpace,
    mediaPipelineOption,
    nowFn,
    paths,
    saveExport,
    setErrorSafe,
    setProgressSafe,
    totalMemory,
  ]);

  return {
    status,
    progress,
    error,
    result,
    busy: status === "exporting",
    start,
    cancel,
    reset,
  };
}

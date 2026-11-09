/**
 * Lazy-loaded video composer runtime (VC1.4–VC1.6).
 *
 * Capture: camera recording or library selection, copy into the draft folder,
 * metadata read from the copied file, validation, then draft + index creation.
 * Trim: VC1.5. After trim, VC1.6 exports a silent 1080×1920 MP4 plus a cover
 * generated from that MP4. The real edit stage replaces the export panel in
 * VC2.2.
 */

import { useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import * as Device from "expo-device";
import { Directory, File, Paths } from "expo-file-system";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { useMe } from "@/entities/user";
import type { PermissionResponse } from "expo";
import { t } from "@/shared/i18n";
import { getLocalVideoMetadata, pickFromLibrary } from "@/shared/media";
import { Button, Screen, Spinner, Text, useTheme } from "@/shared/ui";

import {
  CaptureStep,
  type CapturePermission,
} from "../components/capture-step";
import { EditStep } from "../components/edit-step";
import { TrimStep } from "../components/trim-step";
import { useExport } from "../hooks/use-export";
import { useVideoDraft } from "../hooks/use-video-draft";
import type { VideoComposerError } from "../lib/errors";
import { VIDEO_LIMITS } from "../lib/limits";
import {
  buildUserKey,
  createDraftId,
  draftPaths,
  sourceExtension,
} from "../lib/paths";
import { validateSource } from "../lib/validate-source";
import type {
  VideoComposerParams,
  VideoDraft,
  VideoDraftExport,
  VideoDraftSource,
} from "../types";

type VideoComposerRuntimeProps = {
  params: VideoComposerParams;
};

function dismissComposer(): void {
  if (router.canDismiss()) {
    router.dismiss();
    return;
  }
  router.replace("/");
}

function toCapturePermission(
  response: PermissionResponse | null,
): CapturePermission {
  if (!response) return "loading";
  if (response.granted) return "granted";
  return response.canAskAgain ? "denied" : "blocked";
}

function mimeForSource(uri: string, fallback?: string): string {
  if (fallback?.startsWith("video/")) return fallback;
  switch (sourceExtension(uri)) {
    case "mov":
      return "video/quicktime";
    case "m4v":
      return "video/x-m4v";
    case "3gp":
      return "video/3gpp";
    case "webm":
      return "video/webm";
    default:
      return "video/mp4";
  }
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(totalSeconds / 60)).padStart(2, "0")}:${String(
    totalSeconds % 60,
  ).padStart(2, "0")}`;
}

export default function VideoComposerRuntime({
  params,
}: VideoComposerRuntimeProps) {
  const me = useMe();

  if (!me.data) {
    return (
      <Screen header={false}>
        <View style={styles.center}>
          <Spinner />
          <Text variant="body" color="textSecondary">
            {t("common.loading")}
          </Text>
        </View>
      </Screen>
    );
  }

  return <VideoComposerRuntimeInner params={params} userId={me.data.id} />;
}

function VideoComposerRuntimeInner({
  params,
  userId,
}: VideoComposerRuntimeProps & { userId: string }) {
  const theme = useTheme();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [microphonePermission, requestMicrophonePermission] =
    useMicrophonePermissions();
  const {
    draft,
    loading,
    error,
    saveError,
    audioWarning,
    create,
    update,
    changeStep,
    saveExport,
    flush,
    discard,
  } = useVideoDraft({
    userId,
    draftId: params.draftId,
  });
  const [showCapture, setShowCapture] = useState(params.draftId === undefined);
  const [showExport, setShowExport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const libraryOpenedRef = useRef(false);

  const handleClose = useCallback(() => {
    void flush();
    dismissComposer();
  }, [flush]);

  const ingestSource = useCallback(
    async (uri: string, mimeType: string): Promise<void> => {
      setIngestError(null);
      setBusy(true);

      // Replacing an existing draft from the capture step: drop it only once
      // the user actually provides a new source.
      if (draft) {
        try {
          await discard();
        } catch (failure) {
          setBusy(false);
          setIngestError(
            failure instanceof Error
              ? failure.message
              : t("videoCapture.recordingError"),
          );
          return;
        }
      }

      const draftId = createDraftId();
      const paths = draftPaths(
        Paths.document.uri,
        buildUserKey(userId),
        draftId,
      );
      const extension = sourceExtension(uri);
      const destination = paths.source(extension);
      const removeDirectory = (): void => {
        try {
          const directory = new Directory(paths.directory);
          if (directory.exists) directory.delete();
        } catch {
          // Best effort; cleanup also removes unreferenced folders later.
        }
      };
      let validated = false;

      try {
        const directory = new Directory(paths.directory);
        directory.create({ intermediates: true, idempotent: true });
        await new File(uri).copy(new File(destination), { overwrite: true });

        // Metadata is read from the copied file, never from the picker.
        const metadata = await getLocalVideoMetadata({
          uri: destination,
          width: 0,
          height: 0,
          kind: "video",
          mimeType,
          duration: 0,
        });
        const validation = validateSource(metadata);
        if (!validation.ok) {
          removeDirectory();
          setIngestError(validation.message);
          return;
        }
        validated = true;

        const source: VideoDraftSource = {
          path: destination,
          mimeType,
          width: metadata.width,
          height: metadata.height,
          durationMs: metadata.durationMs,
          fileSize: metadata.fileSize ?? 0,
          rotationDegrees: metadata.rotationDegrees,
          codec: metadata.codec,
          bitDepth: metadata.bitDepth,
          isHdr: metadata.isHdr,
          hasAudio: metadata.hasAudio,
        };

        await create({
          id: draftId,
          source,
          trim: {
            startMs: 0,
            endMs: Math.min(
              metadata.durationMs,
              VIDEO_LIMITS.maxTrimDurationMs,
            ),
          },
        });
        setShowCapture(false);
      } catch (failure) {
        // Before validation the folder only holds our unindexed copy. After
        // validation a partial create may have indexed it, so leave it for
        // resume/cleanup instead of deleting a possibly referenced draft.
        if (!validated) removeDirectory();
        setIngestError(
          failure instanceof Error
            ? failure.message
            : t("videoCapture.recordingError"),
        );
      } finally {
        setBusy(false);
      }
    },
    [create, discard, draft, userId],
  );

  const handleRecorded = useCallback(
    (uri: string) => ingestSource(uri, mimeForSource(uri)),
    [ingestSource],
  );

  const handleChooseFromLibrary = useCallback(async (): Promise<void> => {
    const [picked] = await pickFromLibrary("videos", {
      allowsMultiple: false,
      quality: 1,
      videoMaxDuration: VIDEO_LIMITS.maxSourceDurationMs / 1000,
      allowsEditing: false,
    });
    if (!picked) return;
    await ingestSource(picked.uri, mimeForSource(picked.uri, picked.mimeType));
  }, [ingestSource]);

  // `mode=library` opens the picker once on entry. Defer the call so the
  // effect stays free of synchronous state updates.
  useEffect(() => {
    if (libraryOpenedRef.current) return;
    if (params.draftId !== undefined) return;
    if (params.mode !== "library") return;
    libraryOpenedRef.current = true;
    const timer = setTimeout(() => {
      void handleChooseFromLibrary();
    }, 0);
    return () => clearTimeout(timer);
  }, [handleChooseFromLibrary, params.draftId, params.mode]);

  if (loading) {
    return (
      <Screen header={false}>
        <View style={styles.center}>
          <Spinner />
          <Text variant="body" color="textSecondary">
            {t("common.loading")}
          </Text>
        </View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen header={false} testID="video-composer-draft-error">
        <View style={[styles.center, { gap: theme.space[3] }]}>
          <Text variant="title">{t("videoComposer.draftErrorTitle")}</Text>
          <Text variant="body" color="textSecondary">
            {error.message}
          </Text>
          <Button
            title={t("videoComposer.close")}
            onPress={handleClose}
            testID="video-composer-runtime-close"
          />
        </View>
      </Screen>
    );
  }

  if (draft && !showCapture) {
    if (draft.lastStep === "trim") {
      return (
        <View style={styles.root}>
          <TrimStep
            source={draft.source}
            trim={draft.trim}
            coverTimeMs={draft.cover.timeMs}
            onTrimChange={(trim) => {
              update((current) => ({ ...current, trim }));
            }}
            onCoverChange={(timeMs) => {
              update((current) => ({ ...current, cover: { timeMs } }));
            }}
            onNext={() => changeStep("edit")}
            onBack={() => setShowCapture(true)}
            busy={busy}
          />
          {saveError ? (
            <View
              style={[
                styles.banner,
                {
                  backgroundColor: theme.color.dangerSoft,
                  borderRadius: theme.radius.md,
                },
              ]}
              testID="video-draft-save-error"
            >
              <Text variant="caption" color="danger">
                {saveError.message}
              </Text>
            </View>
          ) : null}
        </View>
      );
    }

    if (showExport) {
      return (
        <ExportStep
          draft={draft}
          userId={userId}
          saveExport={saveExport}
          flush={flush}
          saveErrorMessage={saveError?.message ?? null}
          onBack={() => setShowExport(false)}
          onClose={handleClose}
        />
      );
    }

    return (
      <EditStep
        draft={draft}
        update={update}
        onBack={() => {
          setShowExport(false);
          changeStep("trim");
        }}
        onNext={() => setShowExport(true)}
        onClose={handleClose}
        saveErrorMessage={saveError?.message ?? null}
        audioWarning={audioWarning}
      />
    );
  }

  return (
    <View style={styles.root}>
      <CaptureStep
        cameraPermission={toCapturePermission(cameraPermission)}
        microphoneGranted={microphonePermission?.granted ?? false}
        onRequestCamera={() => {
          void requestCameraPermission();
        }}
        onRequestMicrophone={() => {
          void requestMicrophonePermission();
        }}
        onOpenSettings={() => {
          void Linking.openSettings();
        }}
        onChooseFromLibrary={() => {
          void handleChooseFromLibrary();
        }}
        onRecorded={handleRecorded}
        onClose={handleClose}
        onError={setIngestError}
        busy={busy}
      />
      {ingestError ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor: theme.color.dangerSoft,
              borderRadius: theme.radius.md,
            },
          ]}
          testID="video-capture-error"
        >
          <Text variant="caption" color="danger">
            {ingestError}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function exportErrorMessage(error: VideoComposerError | null): string | null {
  if (!error) return null;
  const key = `videoExport.errors.${error.code}`;
  const translated = t(key);
  return translated === key ? error.message : translated;
}

function ExportStep({
  draft,
  userId,
  saveExport,
  flush,
  saveErrorMessage,
  onBack,
  onClose,
}: {
  draft: VideoDraft;
  userId: string;
  saveExport: (next: VideoDraftExport | null) => Promise<VideoDraft | null>;
  flush: () => Promise<void>;
  saveErrorMessage: string | null;
  onBack: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const durationMs = draft.trim.endMs - draft.trim.startMs;
  const paths = useMemo(
    () => draftPaths(Paths.document.uri, buildUserKey(userId), draft.id),
    [draft.id, userId],
  );
  const exporter = useExport({
    draft,
    paths,
    saveExport,
    totalMemory: Device.totalMemory,
  });
  const exporting = exporter.status === "exporting";
  const ready = exporter.status === "ready";
  const hasReadyExport = draft.export?.status === "ready";
  const exportLabel = exporting
    ? t("videoExport.exporting")
    : hasReadyExport || ready
      ? t("videoExport.reExport")
      : t("videoExport.export");
  const errorMessage = exportErrorMessage(exporter.error);
  const progressPercent = Math.round(exporter.progress * 100);

  const handleExport = useCallback(() => {
    void (async () => {
      await flush();
      await exporter.start();
    })();
  }, [exporter, flush]);

  return (
    <Screen header={false} testID="video-export-step">
      <View style={[styles.center, { gap: theme.space[3] }]}>
        <Text variant="title">
          {ready ? t("videoExport.readyTitle") : t("videoExport.title")}
        </Text>
        <Text variant="body" color="textSecondary">
          {ready
            ? t("videoExport.readyBody")
            : exporting
              ? t("videoExport.exportingBody")
              : t("videoExport.body")}
        </Text>
        <Text variant="caption" color="textTertiary">
          {`${draft.source.width}×${draft.source.height} · ${formatDuration(durationMs)}`}
        </Text>

        <View
          accessibilityRole="progressbar"
          accessibilityLabel={t("videoExport.progressLabel")}
          accessibilityValue={{ min: 0, max: 100, now: progressPercent }}
          testID="video-export-progress"
          style={[
            styles.progressTrack,
            {
              backgroundColor: theme.color.surfaceMuted,
              borderRadius: theme.radius.md,
            },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${progressPercent}%` as `${number}%`,
                backgroundColor: theme.color.primary,
                borderRadius: theme.radius.md,
              },
            ]}
          />
        </View>

        {errorMessage ? (
          <Text
            variant="caption"
            color="danger"
            testID="video-export-error"
          >
            {errorMessage}
          </Text>
        ) : null}
        {saveErrorMessage ? (
          <Text variant="caption" color="danger">
            {saveErrorMessage}
          </Text>
        ) : null}
        {ready && exporter.result ? (
          <Text
            variant="caption"
            color="textSecondary"
            testID="video-export-result"
          >
            {`${formatBytes(exporter.result.fileSize)} · ${formatDuration(exporter.result.durationMs)}`}
          </Text>
        ) : null}

        <Button
          title={exportLabel}
          onPress={handleExport}
          disabled={exporting}
          loading={exporting}
          testID="video-export-button"
        />
        {exporting ? (
          <Button
            title={t("videoExport.cancel")}
            variant="danger"
            onPress={exporter.cancel}
            testID="video-export-cancel"
          />
        ) : null}
        <Button
          title={t("videoTrim.back")}
          variant="secondary"
          onPress={onBack}
          disabled={exporting}
          testID="video-export-back"
        />
        <Button
          title={t("videoComposer.close")}
          variant="ghost"
          onPress={onClose}
          disabled={exporting}
          testID="video-composer-runtime-close"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  banner: {
    position: "absolute",
    left: 16,
    right: 16,
    top: 96,
    padding: 12,
  },
  progressTrack: {
    width: "100%",
    height: 8,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
  },
});

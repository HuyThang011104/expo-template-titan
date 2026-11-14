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
import { Directory, File, Paths } from "expo-file-system";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { useMe } from "@/entities/user";
import type { PermissionResponse } from "expo";
import { ANALYTICS_EVENTS, trackEvent } from "@/shared/analytics";
import { t } from "@/shared/i18n";
import { getLocalVideoMetadata, pickFromLibrary } from "@/shared/media";
import { Button, Screen, Spinner, Text, useTheme } from "@/shared/ui";

import {
  CaptureStep,
  type CapturePermission,
} from "../components/capture-step";
import { EditStep } from "../components/edit-step";
import { PublishStep } from "../components/publish-step";
import { TrimStep } from "../components/trim-step";
import { useVideoDraft } from "../hooks/use-video-draft";
import {
  ageBucket,
  durationBucket,
  resolutionBucket,
} from "../lib/composition";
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
  VideoDraftSource,
} from "../types";

type VideoComposerRuntimeProps = {
  params: VideoComposerParams;
};

type VideoSourceKind = "camera" | "library";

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
    saveUpload,
    flush,
    discard,
  } = useVideoDraft({
    userId,
    draftId: params.draftId,
  });
  const [showCapture, setShowCapture] = useState(params.draftId === undefined);
  const [busy, setBusy] = useState(false);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const libraryOpenedRef = useRef(false);
  const resumeAdjustedRef = useRef(false);
  const publishFailedRef = useRef(false);
  const [duplicateWarning, setDuplicateWarning] = useState(false);

  const handleClose = useCallback(() => {
    void flush();
    dismissComposer();
  }, [flush]);

  const handlePublishFailed = useCallback(() => {
    publishFailedRef.current = true;
  }, []);

  // `video_composer_opened` fires once per composer entry (spec §17).
  useEffect(() => {
    trackEvent(ANALYTICS_EVENTS.videoComposerOpened, {
      source: params.draftId
        ? "draft"
        : params.mode === "library"
          ? "library"
          : "capture",
    });
  }, [params.draftId, params.mode]);

  /**
   * Editing after a failed publish means the same Idempotency-Key could replay
   * the original server post and silently drop the edit (§11.4). Mint a new key
   * on the first edit and warn about a possible duplicate.
   */
  const handleDraftUpdate = useCallback(
    (updater: (current: VideoDraft) => VideoDraft) => {
      if (publishFailedRef.current) {
        publishFailedRef.current = false;
        update((current) => ({
          ...updater(current),
          clientPostId: createDraftId(),
        }));
        setDuplicateWarning(true);
        return;
      }
      update(updater);
    },
    [update],
  );

  const handlePosted = useCallback(async () => {
    try {
      await discard();
    } catch {
      // The post is live; a failed local cleanup is handled by app-start cleanup.
    }
    dismissComposer();
  }, [discard]);

  // Resume rule (§9.4): a draft saved on the publish step without a usable
  // export lands back on Edit instead of pretending it can post. Only the
  // first load is adjusted; navigating to Publish afterwards is intentional.
  useEffect(() => {
    if (resumeAdjustedRef.current) return;
    if (!draft) return;
    resumeAdjustedRef.current = true;
    if (params.draftId === undefined) return;
    trackEvent(ANALYTICS_EVENTS.videoDraftResumed, {
      step: draft.lastStep,
      ageBucket: ageBucket(Date.parse(draft.createdAt)),
    });
    const noUsableExport =
      !draft.export || draft.export.status !== "ready";
    if (draft.lastStep === "publish" && noUsableExport) {
      changeStep("edit");
    }
  }, [changeStep, draft, params.draftId]);

  const ingestSource = useCallback(
    async (
      uri: string,
      mimeType: string,
      sourceKind: VideoSourceKind,
    ): Promise<void> => {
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
        trackEvent(ANALYTICS_EVENTS.videoSourceSelected, {
          sourceKind,
          durationBucket: durationBucket(metadata.durationMs),
          resolutionBucket: resolutionBucket(metadata.width, metadata.height),
        });
        trackEvent(ANALYTICS_EVENTS.videoDraftSaved, { step: "trim" });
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
    (uri: string) => ingestSource(uri, mimeForSource(uri), "camera"),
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
    await ingestSource(
      picked.uri,
      mimeForSource(picked.uri, picked.mimeType),
      "library",
    );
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
            coverCustom={draft.cover.custom}
            onTrimChange={(trim) => {
              handleDraftUpdate((current) => ({ ...current, trim }));
            }}
            onCoverChange={(timeMs) => {
              handleDraftUpdate((current) => ({
                ...current,
                cover: { timeMs, custom: true },
                coverMediaId: null,
              }));
            }}
            onCoverCustomChange={(custom) => {
              handleDraftUpdate((current) => ({
                ...current,
                cover: { ...current.cover, custom },
                ...(custom ? {} : { coverMediaId: null }),
              }));
            }}
            onNext={() => {
              trackEvent(ANALYTICS_EVENTS.videoTrimCommitted, {
                durationBucket: durationBucket(
                  draft.trim.endMs - draft.trim.startMs,
                ),
              });
              changeStep("edit");
            }}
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

    if (draft.lastStep === "publish") {
      return (
        <PublishStep
          draft={draft}
          userId={userId}
          update={handleDraftUpdate}
          saveExport={saveExport}
          saveUpload={saveUpload}
          flush={flush}
          onBack={() => changeStep("edit")}
          onClose={handleClose}
          onChangeCover={() => changeStep("trim")}
          onUseSystemCover={() => {
            handleDraftUpdate((current) => ({
              ...current,
              cover: { ...current.cover, custom: false },
              coverMediaId: null,
            }));
          }}
          onPosted={() => {
            void handlePosted();
          }}
          onPublishFailed={handlePublishFailed}
          duplicateWarning={duplicateWarning}
        />
      );
    }

    return (
      <EditStep
        draft={draft}
        update={handleDraftUpdate}
        onBack={() => changeStep("trim")}
        onNext={() => changeStep("publish")}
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

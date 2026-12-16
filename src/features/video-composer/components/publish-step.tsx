/**
 * Publish stage (VC4.2, spec §4.8).
 *
 * Caption + cover + duration/size/audio summary, then Post:
 * - `not_exported`/`stale` → export first, then upload.
 * - `ready` → upload the existing MP4/cover.
 * - offline → Post disabled with a connect message; the draft stays open.
 * - export progress has its own Cancel; upload shows "Posting…" and keeps the
 *   app awake. App background aborts and keeps the draft (see hooks).
 */

import { Image } from "expo-image";
import { useKeepAwake } from "expo-keep-awake";
import { Paths } from "expo-file-system";
import * as Device from "expo-device";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Alert,
  Pressable,
  StyleSheet,
  View,
} from "react-native";

import { t } from "@/shared/i18n";
import { hapticError, hapticSuccess } from "@/shared/lib/haptics";
import { useIsOffline } from "@/shared/network/use-is-offline";
import {
  Button,
  Screen,
  Text,
  TextArea,
  useTheme,
} from "@/shared/ui";

import type { PublishError } from "../api/publish";
import { useExport } from "../hooks/use-export";
import { usePublishVideo } from "../hooks/use-publish-video";
import type { VideoComposerError } from "../lib/errors";
import { formatClock } from "../lib/format";
import { buildUserKey, draftPaths } from "../lib/paths";
import { trimDurationMs } from "../lib/trim";
import { EditorChrome } from "../chrome/editor-chrome";
import { CoverSheet } from "./cover-sheet";
import type {
  VideoDraft,
  VideoDraftAudio,
  VideoDraftExport,
  VideoDraftUploadPatch,
} from "../types";

export type PublishStepProps = {
  draft: VideoDraft;
  userId: string;
  update: (updater: (draft: VideoDraft) => VideoDraft) => void;
  saveExport: (next: VideoDraftExport | null) => Promise<VideoDraft | null>;
  saveUpload: (
    patch: VideoDraftUploadPatch,
  ) => Promise<VideoDraft | null>;
  flush: () => Promise<void>;
  onBack: () => void;
  onClose: () => void;
  onPosted: () => void;
  /** Fired once per failed upload so the editor can mint a new idempotency key. */
  onPublishFailed?: () => void;
  /** Shown when an edit after a failed publish may create a duplicate. */
  duplicateWarning?: boolean;
  fetchImpl?: typeof fetch;
};

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "—";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function audioSummary(audio: VideoDraftAudio): string {
  const parts: string[] = [];
  if (audio.originalVolume > 0) parts.push(t("videoPublish.audioOriginal"));
  if (audio.music) parts.push(t("videoPublish.audioMusic"));
  if (audio.voice) parts.push(t("videoPublish.audioVoice"));
  if (parts.length === 0) return t("videoPublish.audioNone");
  return parts.join(" + ");
}

function retryAfterSecondsOf(
  error: PublishError | VideoComposerError | null,
): number | null {
  if (!error) return null;
  const candidate = (error as { retryAfterSeconds?: unknown }).retryAfterSeconds;
  return typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0
    ? Math.ceil(candidate)
    : null;
}

function publishErrorMessage(
  error: PublishError | VideoComposerError | null,
): string | null {
  if (!error) return null;
  const publishKey = `videoPublish.errors.${error.code}`;
  const publishText = t(publishKey);
  const base =
    publishText !== publishKey
      ? publishText
      : (() => {
          const exportKey = `videoExport.errors.${error.code}`;
          const exportText = t(exportKey);
          return exportText !== exportKey ? exportText : error.message;
        })();
  const retryAfterSeconds = retryAfterSecondsOf(error);
  return retryAfterSeconds === null ? base : `${base} (${retryAfterSeconds}s)`;
}

function isStale(draft: VideoDraft): boolean {
  if (!draft.export) return false;
  if (draft.export.status === "stale") return true;
  return Date.parse(draft.updatedAt) > Date.parse(draft.export.createdAt);
}

function KeepAwakeWhileBusy({ busy }: { busy: boolean }) {
  if (!busy) return null;
  return <KeepAwakeActive />;
}

function KeepAwakeActive() {
  useKeepAwake("video-publish");
  return null;
}

export function PublishStep({
  draft,
  userId,
  update,
  saveExport,
  saveUpload,
  flush,
  onBack,
  onClose,
  onPosted,
  onPublishFailed,
  duplicateWarning = false,
  fetchImpl,
}: PublishStepProps) {
  const theme = useTheme();
  const offline = useIsOffline();
  const [coverVisible, setCoverVisible] = useState(false);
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
  const [posted, setPosted] = useState(false);
  const publisher = usePublishVideo({
    draft,
    fetchImpl,
    checkpoint: (patch) => saveUpload(patch),
    onSuccess: () => {
      setPosted(true);
      onPosted();
    },
  });

  const failedReportedRef = useRef(false);
  useEffect(() => {
    if (publisher.status === "uploading") {
      failedReportedRef.current = false;
      return;
    }
    if (publisher.status === "failed" && !failedReportedRef.current) {
      failedReportedRef.current = true;
      onPublishFailed?.();
    }
  }, [onPublishFailed, publisher.status]);

  // Screen-reader completion announcements + haptics (spec §15.1/§15.3).
  const exportNoticeRef = useRef(exporter.status);
  useEffect(() => {
    if (exportNoticeRef.current === exporter.status) return;
    exportNoticeRef.current = exporter.status;
    if (exporter.status === "ready") {
      void hapticSuccess();
      AccessibilityInfo.announceForAccessibility(t("videoExport.readyTitle"));
    } else if (exporter.status === "failed") {
      void hapticError();
      AccessibilityInfo.announceForAccessibility(
        publishErrorMessage(exporter.error) ?? t("videoExport.errors.EXPORT_FAILED"),
      );
    }
  }, [exporter.error, exporter.status]);

  const publishNoticeRef = useRef(publisher.status);
  useEffect(() => {
    if (publishNoticeRef.current === publisher.status) return;
    publishNoticeRef.current = publisher.status;
    if (publisher.status === "succeeded") {
      void hapticSuccess();
    } else if (publisher.status === "failed") {
      void hapticError();
      AccessibilityInfo.announceForAccessibility(
        publishErrorMessage(publisher.error) ?? t("videoPublish.errors.FAILED"),
      );
    }
  }, [publisher.error, publisher.status]);

  const durationMs = trimDurationMs(draft.trim);
  const exporting = exporter.status === "exporting";
  const publishing = publisher.busy;
  const busy = exporting || publishing;
  const stale = isStale(draft);
  const hasReadyExport = draft.export?.status === "ready" && !stale;
  // A checkpointed session can finish without the exported file (it only
  // needs bytes for a fresh or expired `initialized` session).
  const needsExportFile = !draft.upload || draft.upload.status === "initialized";
  const error = publisher.error ?? exporter.error;
  const errorMessage = publishErrorMessage(error);
  const progressPercent = publishing
    ? Math.round(publisher.progress)
    : Math.round(exporter.progress * 100);
  const coverReady =
    (draft.export !== null && !stale) || exporter.status === "ready";
  // Tỉ lệ cover bám theo export (hoặc source upright khi chưa export)
  // để video ngang 16:9 không bị ép khung 9:16.
  const coverAspect = (() => {
    if (draft.export) return draft.export.width / Math.max(1, draft.export.height);
    const swap =
      draft.source.rotationDegrees === 90 ||
      draft.source.rotationDegrees === 270;
    const w = swap ? draft.source.height : draft.source.width;
    const h = swap ? draft.source.width : draft.source.height;
    return w / Math.max(1, h);
  })();

  async function handlePost(): Promise<void> {
    if (offline || busy || posted) return;

    let exportPath =
      hasReadyExport && draft.export ? draft.export.path : null;
    if (!exportPath && needsExportFile) {
      const finished = await exporter.start();
      if (!finished) return;
      exportPath = finished.path;
    }

    // System frame never uploads or sends a cover; clear any stale upload.
    if (!draft.cover.custom && draft.coverMediaId) {
      update((current) => ({ ...current, coverMediaId: null }));
    }

    // Persist the latest caption before the upload starts (auto-save flush).
    await flush();
    await publisher.publish(
      exportPath ?? paths.exportFile,
      draft.cover.custom ? paths.cover : undefined,
    );
  }

  const postLabel = publishing
    ? t("videoPublish.posting")
    : exporting
      ? t("videoPublish.exporting")
      : t("videoPublish.post");

  function handleSelectCover(timeMs: number): void {
    update((current) => ({
      ...current,
      cover: { timeMs, custom: true },
      coverMediaId: null,
    }));
  }

  function handleUseSystemCover(): void {
    update((current) => ({
      ...current,
      cover: { ...current.cover, custom: false },
      coverMediaId: null,
    }));
  }

  // Leaving mid-export/upload aborts the run but keeps the draft (hooks clean
  // up on unmount; checkpoints persist for resume). Guard the tap with a
  // confirm so a slip doesn't kill a long upload.
  function confirmLeave(action: () => void): void {
    if (!busy) {
      action();
      return;
    }
    Alert.alert(
      t("videoPublish.leaveBusyTitle"),
      t("videoPublish.leaveBusyBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("videoPublish.leaveBusyLeave"),
          style: "destructive",
          onPress: () => {
            if (exporting) exporter.cancel();
            action();
          },
        },
      ],
    );
  }

  return (
    <Screen header={false} testID="video-publish-step">
      <View style={[styles.root, { padding: theme.space[4] }]}>
        <EditorChrome
          title={t("videoPublish.caption")}
          step={3}
          totalSteps={3}
          onBack={() => confirmLeave(onBack)}
          backLabel={t("videoTrim.back")}
          onClose={() => confirmLeave(onClose)}
          closeLabel={t("videoComposer.close")}
          onNext={() => {
            void handlePost();
          }}
          nextTitle={postLabel}
          nextDisabled={offline || busy || posted}
          nextLoading={publishing || exporting}
          testID="video-publish-chrome"
        />

        <View style={styles.content}>
          <View
            style={[
              styles.cover,
              {
                backgroundColor: "black",
                borderRadius: theme.radius.md,
                aspectRatio: coverAspect,
              },
            ]}
          >
            {draft.cover.custom && coverReady ? (
              <Image
                source={{ uri: paths.cover }}
                style={styles.coverImage}
                contentFit="cover"
                testID="video-publish-cover"
              />
            ) : (
              <View style={styles.coverPlaceholder}>
                <Text variant="caption" color="textTertiary">
                  {draft.cover.custom
                    ? t("videoPublish.coverPending")
                    : t("videoPublish.coverSystem")}
                </Text>
              </View>
            )}
          </View>

          <TextArea
            label={t("videoPublish.caption")}
            placeholder={t("videoPublish.captionPlaceholder")}
            value={draft.caption}
            onChangeText={(caption) =>
              update((current) => ({ ...current, caption }))
            }
            maxLength={280}
            counter
            editable={!busy}
            testID="video-publish-caption"
          />

          <View style={styles.summary}>
            <SummaryRow
              label={t("videoPublish.cover")}
              value={
                draft.cover.custom
                  ? t("videoPublish.coverCustom")
                  : t("videoPublish.coverSystem")
              }
              onPress={() => setCoverVisible(true)}
              disabled={busy}
              testID="video-cover-change"
            />
            {draft.cover.custom && !busy ? (
              <Button
                title={t("videoPublish.useSystemCover")}
                variant="ghost"
                size="sm"
                onPress={handleUseSystemCover}
                testID="video-cover-system"
              />
            ) : null}
            <SummaryRow
              label={t("videoPublish.duration")}
              value={formatClock(durationMs)}
            />
            <SummaryRow
              label={t("videoPublish.size")}
              value={formatBytes(
                hasReadyExport ? (draft.export?.fileSize ?? 0) : 0,
              )}
            />
            <SummaryRow
              label={t("videoPublish.audio")}
              value={audioSummary(draft.audio)}
            />
          </View>

          <View style={styles.progressRow}>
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
            <Text
              variant="caption"
              color="textSecondary"
              style={styles.progressNumber}
              testID="video-export-progress-text"
            >
              {`${progressPercent}%`}
            </Text>
          </View>

          <Text
            variant="caption"
            color="textSecondary"
            accessibilityLiveRegion="polite"
            testID="video-publish-status"
          >
            {exporting
              ? t("videoPublish.exportingBody")
              : publisher.status === "preparing"
                ? t("videoPublish.preparingBody")
                : publisher.status === "uploading"
                  ? t("videoPublish.uploadingBody")
                  : publisher.status === "processing"
                    ? t("videoPublish.processingBody")
                    : publisher.status === "posting"
                      ? t("videoPublish.postingBody")
                      : hasReadyExport || draft.upload?.status === "ready"
                        ? t("videoPublish.readyBody")
                        : t("videoPublish.notExportedBody")}
          </Text>

          {/* Fixed-height notice zone: offline/duplicate/error lines never
              shift the Post chrome or the cancel button. */}
          <View style={styles.noticeZone} testID="video-publish-notices">
            {offline ? (
              <Text
                variant="caption"
                color="warning"
                testID="video-publish-offline"
              >
                {t("videoPublish.offline")}
              </Text>
            ) : null}
            {duplicateWarning ? (
              <Text
                variant="caption"
                color="warning"
                testID="video-publish-duplicate-warning"
              >
                {t("videoPublish.duplicateWarning")}
              </Text>
            ) : null}
            {errorMessage ? (
              <Text
                variant="caption"
                color="danger"
                testID="video-publish-error"
              >
                {errorMessage}
              </Text>
            ) : null}
          </View>

          {exporting ? (
            <Button
              title={t("videoExport.cancel")}
              variant="danger"
              onPress={exporter.cancel}
              testID="video-export-cancel"
            />
          ) : null}
        </View>
      </View>

      <CoverSheet
        visible={coverVisible}
        onClose={() => setCoverVisible(false)}
        source={draft.source}
        trim={draft.trim}
        coverTimeMs={draft.cover.timeMs}
        coverCustom={draft.cover.custom}
        onSelect={handleSelectCover}
        onUseSystem={handleUseSystemCover}
      />

      <KeepAwakeWhileBusy busy={busy} />
    </Screen>
  );
}

function SummaryRow({
  label,
  value,
  onPress,
  disabled = false,
  testID,
}: {
  label: string;
  value: string;
  onPress?: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const content = (
    <View style={styles.summaryRow}>
      <Text variant="caption" color="textSecondary">
        {label}
      </Text>
      <Text variant="caption" color="textPrimary">
        {value}
      </Text>
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={{
        borderRadius: theme.radius.sm,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: 12,
  },
  content: {
    flex: 1,
    gap: 12,
  },
  cover: {
    alignSelf: "center",
    width: 144,
    overflow: "hidden",
  },
  coverImage: {
    width: "100%",
    height: "100%",
  },
  coverPlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
  },
  summary: {
    gap: 6,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  progressTrack: {
    flex: 1,
    height: 8,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
  },
  progressNumber: {
    fontVariant: ["tabular-nums"],
    minWidth: 40,
    textAlign: "right",
  },
  noticeZone: {
    minHeight: 20,
    gap: 4,
  },
});

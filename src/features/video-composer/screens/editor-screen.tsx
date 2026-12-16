/**
 * E3 Editor hub — P2 TikTok-lite (plan `schedule/video-editor-tiktok-lite-plan.md`).
 *
 * TikTok-like single editor: one full-bleed Skia preview, vertical toolbar
 * on the right (Text / Music / Volume). Trim panel, sticker sheet and
 * voice-over UI were removed in P0: TrimPanel created a second decoder +
 * thumbnail generation that lagged on real Android devices, and sticker
 * selection boxes never matched the rendered Skia image. Legacy
 * stickers/drawings/voice still render and export (backward-compat), but
 * the UI no longer creates them. No cover UI here — cover lives in
 * Publish only.
 */

import * as Device from "expo-device";
import { Paths } from "expo-file-system";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ANALYTICS_EVENTS, trackEvent } from "@/shared/analytics";
import { t } from "@/shared/i18n";
import { hapticLight, hapticWarning } from "@/shared/lib/haptics";
import { Button, Icon, PressableScale, Text, useTheme } from "@/shared/ui";
import type { IconName } from "@/shared/ui";

import { removeAudioFile } from "../lib/audio-files";
import { EditorChrome } from "../chrome/editor-chrome";
import { MusicPickerSheet } from "../components/music-picker-sheet";
import { NowPlayingBar } from "../components/now-playing-bar";
import { OverlayCanvas } from "../components/overlay-canvas";
import { VolumeSheet } from "../components/volume-sheet";
import {
  DEFAULT_TEXT_INPUT,
  TextEditorSheet,
} from "../components/text-editor-sheet";
import { useOverlayEditor } from "../hooks/use-overlay-editor";
import { VIDEO_MULTITRACK_AUDIO } from "../lib/audio-config";
import {
  enterEditorAudioSession,
  exitEditorAudioSession,
} from "../lib/audio-session";
import {
  buildComposition,
  createPreviewDrawFrame,
  ensureVideoMemoryConfigured,
  resolvePreviewMaxLongSide,
} from "../lib/composition";
import {
  buildOverlayResources,
} from "../lib/overlay-assets";
import type { OverlayLimitCode } from "../lib/overlay-renderer";
import { buildUserKey, draftPaths } from "../lib/paths";
import type { VideoDraft, VideoDraftAudio } from "../types";
import type { NewTextOverlayInput } from "../hooks/use-overlay-editor";

export type EditorScreenProps = {
  draft: VideoDraft;
  update: (updater: (draft: VideoDraft) => VideoDraft) => void;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
  saveErrorMessage?: string | null;
  audioWarning?: boolean;
};

type TextSheetState =
  | { mode: "new"; initial: NewTextOverlayInput }
  | { mode: "edit"; layerId: string; initial: NewTextOverlayInput };

function limitMessage(code: OverlayLimitCode): string {
  const key = `videoEdit.limits.${code}`;
  const translated = t(key);
  return translated === key ? t("videoEdit.limits.DEFAULT") : translated;
}

export function EditorScreen({
  draft,
  update,
  onBack,
  onNext,
  onClose,
  saveErrorMessage = null,
  audioWarning = false,
}: EditorScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  // Full-bleed stage: the normalized overlay model scales to any size.
  const stageWidth = Math.max(120, windowWidth);
  const stageHeight = Math.max(240, windowHeight);

  const editor = useOverlayEditor({
    overlays: draft.overlays,
    fit: draft.fit,
    onChange: (overlays) => update((current) => ({ ...current, overlays })),
    onFitChange: (fit) => update((current) => ({ ...current, fit })),
  });

  const [textSheet, setTextSheet] = useState<TextSheetState | null>(null);
  const [textSheetKey, setTextSheetKey] = useState(0);
  const [musicVisible, setMusicVisible] = useState(false);
  const [volumeVisible, setVolumeVisible] = useState(false);

  const paths = useMemo(
    () => draftPaths(Paths.document.uri, buildUserKey(draft.userId), draft.id),
    [draft.id, draft.userId],
  );
  // P0: trim UI removed. Composition uses the persisted draft.trim as-is
  // (new drafts are created full-range). No playhead/seek state: the Skia
  // preview is the single player and loops on its own.
  const compositionDurationMs = draft.trim.endMs - draft.trim.startMs;
  const totalMemory = Device.totalMemory ?? null;
  const previewMaxLongSide = resolvePreviewMaxLongSide(totalMemory);
  const overlayCount =
    draft.overlays.text.length +
    draft.overlays.stickers.length +
    (draft.overlays.drawing ? 1 : 0);
  const stageLabel = `${t("videoEdit.stageLabel")}, ${Math.round(
    compositionDurationMs / 1000,
  )} ${t("videoEdit.stageSeconds")}, ${overlayCount} ${t(
    "videoEdit.stageOverlays",
  )}`;

  useEffect(() => {
    void enterEditorAudioSession();
    ensureVideoMemoryConfigured(totalMemory);
    return () => {
      void exitEditorAudioSession();
    };
  }, [totalMemory]);

  // Playhead/seek removed with trim UI (P0). Duration is read-only here.
  const composition = useMemo(() => {
    try {
      return buildComposition({
        sourcePath: draft.source.path,
        trim: draft.trim,
        audio: draft.audio,
        maxLongSide: previewMaxLongSide,
      });
    } catch {
      return null;
    }
  }, [
    draft.audio,
    draft.source.path,
    draft.trim,
    previewMaxLongSide,
  ]);

  const resources = useMemo(
    () => buildOverlayResources(draft.overlays, stageWidth, stageHeight),
    [draft.overlays, stageHeight, stageWidth],
  );

  const drawFrame = useMemo(
    () =>
      createPreviewDrawFrame({
        fit: draft.fit,
        resources,
        liveOverlays: editor.liveOverlays,
        mirror: draft.source.mirror ?? false,
      }),
    [draft.fit, draft.source.mirror, editor.liveOverlays, resources],
  );

  const closeSheets = useCallback((): void => {
    setMusicVisible(false);
    setVolumeVisible(false);
  }, []);

  const handleSelect = (id: string | null): void => {
    editor.select(id);
    if (id) void hapticLight();
  };

  const handleDelete = (id?: string): void => {
    const targetId = id ?? editor.selectedOverlay?.id;
    if (!targetId) return;
    void hapticWarning();
    editor.removeLayer(targetId);
  };

  const openNewText = (): void => {
    closeSheets();
    setTextSheet({ mode: "new", initial: { ...DEFAULT_TEXT_INPUT } });
    setTextSheetKey((key) => key + 1);
  };

  const openEditText = (id: string): void => {
    const layer = draft.overlays.text.find((item) => item.id === id);
    if (!layer) return;
    closeSheets();
    setTextSheet({
      mode: "edit",
      layerId: id,
      initial: {
        text: layer.text,
        font: layer.font,
        color: layer.color,
        align: layer.align,
        background: layer.background,
        backgroundColor: layer.backgroundColor,
        ["fontSize"]: layer.fontSize,
        outline: layer.outline,
        outlineColor: layer.outlineColor,
        opacity: layer.opacity,
      },
    });
    setTextSheetKey((key) => key + 1);
  };

  const finishText = (input: NewTextOverlayInput): void => {
    if (!textSheet) return;
    if (textSheet.mode === "new") {
      editor.addText(input);
      trackEvent(ANALYTICS_EVENTS.videoOverlayAdded, { kind: "text" });
    } else {
      editor.updateText(textSheet.layerId, {
        text: input.text,
        font: input.font,
        color: input.color,
        align: input.align,
        background: input.background,
        backgroundColor: input.backgroundColor,
        outline: input.outline,
        outlineColor: input.outlineColor,
        opacity: input.opacity,
      });
    }
    setTextSheet(null);
  };

  const handleDeleteTextSheet = (): void => {
    if (textSheet?.mode !== "edit") return;
    void hapticWarning();
    editor.removeLayer(textSheet.layerId);
    setTextSheet(null);
  };

  const openMusic = (): void => {
    setTextSheet(null);
    setVolumeVisible(false);
    setMusicVisible(true);
  };

  const openVolume = (): void => {
    setTextSheet(null);
    setMusicVisible(false);
    setVolumeVisible(true);
  };

  const removeMusic = (): void => {
    const music = draft.audio.music;
    if (!music) return;
    void hapticWarning();
    void removeAudioFile(paths.music);
    update((current) => ({
      ...current,
      audio: { ...current.audio, music: null },
    }));
  };

  const hasDrawing = draft.overlays.drawing !== null;
  const selectedMusic = draft.audio.music;
  // P2: toolbar music badge shows the shortened track name.
  const musicBadge =
    selectedMusic && selectedMusic.name.length > 10
      ? `${selectedMusic.name.slice(0, 10)}…`
      : (selectedMusic?.name ?? null);

  return (
    <View testID="video-editor-screen" style={styles.root}>
      <OverlayCanvas
        composition={composition}
        drawFrame={drawFrame}
        width={stageWidth}
        height={stageHeight}
        fit={draft.fit}
        liveOverlays={editor.liveOverlays}
        resources={resources}
        selected={editor.selectedOverlay}
        accessibilityLabel={stageLabel}
        onSelect={handleSelect}
        onCommit={editor.commitLive}
        onEditText={openEditText}
        onDelete={handleDelete}
        testID="video-editor-stage"
      />

      <View
        pointerEvents="none"
        style={[
          styles.scrimTop,
          {
            height: insets.top + 96,
            backgroundColor: theme.color.overlay,
          },
        ]}
      />
      <View style={styles.chromeWrap}>
        <EditorChrome
          title={t("videoEdit.next")}
          step={2}
          totalSteps={3}
          onBack={onBack}
          backLabel={t("videoTrim.back")}
          onClose={onClose}
          closeLabel={t("videoComposer.close")}
          onNext={onNext}
          nextTitle={t("videoEdit.next")}
          testID="video-editor-chrome"
        />
      </View>

      <View
        style={[
          styles.toolbar,
          {
            right: theme.space[3],
            top: windowHeight * 0.28,
            gap: theme.space[2],
          },
        ]}
        testID="video-editor-toolbar"
      >
        <ToolButton
          icon="text"
          label={t("videoEdit.toolText")}
          testID="video-editor-tool-text"
          onPress={openNewText}
        />
        <ToolButton
          icon="music"
          label={musicBadge ?? t("videoEdit.toolMusic")}
          accessibilityLabel={selectedMusic?.name ?? t("videoEdit.toolMusic")}
          testID="video-editor-tool-music"
          onPress={openMusic}
          selected={
            musicVisible ||
            draft.audio.music !== null ||
            draft.audio.voice !== null
          }
          disabled={!VIDEO_MULTITRACK_AUDIO}
        />
        <ToolButton
          icon="volume"
          label={t("videoEdit.toolVolume")}
          testID="video-editor-tool-volume"
          onPress={openVolume}
          selected={volumeVisible}
          disabled={!VIDEO_MULTITRACK_AUDIO}
        />
      </View>

      {selectedMusic ? (
        <View
          style={[
            styles.nowPlaying,
            {
              left: theme.space[4],
              bottom: Math.max(insets.bottom, 12) + 76,
            },
          ]}
        >
          <NowPlayingBar
            trackName={selectedMusic.name}
            durationMs={selectedMusic.durationMs}
            onChange={openMusic}
            onRemove={removeMusic}
          />
        </View>
      ) : null}

      <View
        style={[
          styles.bottomStack,
          {
            paddingBottom: Math.max(insets.bottom, 12),
            paddingHorizontal: theme.space[4],
          },
        ]}
      >
        {(editor.canUndo || editor.canRedo || editor.selectedOverlay) && (
          <View style={styles.utilityRow} testID="video-editor-utility-row">
            <UtilityButton
              label={t("videoEdit.undo")}
              testID="video-editor-undo"
              disabled={!editor.canUndo}
              onPress={editor.undo}
            />
            <UtilityButton
              label={t("videoEdit.redo")}
              testID="video-editor-redo"
              disabled={!editor.canRedo}
              onPress={editor.redo}
            />
            {editor.selectedOverlay ? (
              <UtilityButton
                label={t("videoEdit.deleteLayer")}
                testID="video-editor-layer-delete"
                danger
                onPress={handleDelete}
              />
            ) : null}
            <UtilityButton
              label={
                draft.fit === "cover"
                  ? t("videoEdit.fitCover")
                  : t("videoEdit.fitContain")
              }
              testID="video-editor-fit"
              onPress={editor.toggleFit}
            />
          </View>
        )}
        {editor.error ? (
          <View
            style={[
              styles.banner,
              {
                backgroundColor: theme.color.dangerSoft,
                borderRadius: theme.radius.md,
              },
            ]}
            testID="video-editor-overlay-error"
          >
            <Text variant="caption" color="danger">
              {limitMessage(editor.error)}
            </Text>
          </View>
        ) : null}
        {saveErrorMessage ? (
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
              {saveErrorMessage}
            </Text>
          </View>
        ) : null}
        {audioWarning ? (
          <View
            style={[
              styles.banner,
              {
                backgroundColor: theme.color.warningSoft,
                borderRadius: theme.radius.md,
              },
            ]}
            testID="video-audio-missing-warning"
          >
            <Text variant="caption" color="warning">
              {t("videoAudio.missingFile")}
            </Text>
          </View>
        ) : null}
        {hasDrawing ? (
          <View
            style={[
              styles.banner,
              {
                backgroundColor: theme.color.warningSoft,
                borderRadius: theme.radius.md,
              },
            ]}
            testID="video-editor-drawing-legacy"
          >
            <Text variant="caption" color="warning">
              {t("videoEdit.limits.DRAWING_LEGACY")}
            </Text>
            <Button
              title={t("videoEdit.deleteLayer")}
              size="sm"
              variant="secondary"
              onPress={() => editor.setDrawing(null)}
              testID="video-editor-drawing-remove"
            />
          </View>
        ) : null}
      </View>

      <TextEditorSheet
        key={textSheetKey}
        visible={textSheet !== null}
        title={
          textSheet?.mode === "edit"
            ? t("videoText.editTitle")
            : t("videoText.addTitle")
        }
        initial={textSheet?.initial ?? DEFAULT_TEXT_INPUT}
        onCancel={() => setTextSheet(null)}
        onDone={finishText}
        onDelete={handleDeleteTextSheet}
        showDelete={textSheet?.mode === "edit"}
      />

      <MusicPickerSheet
        visible={musicVisible}
        onClose={() => setMusicVisible(false)}
        draft={draft}
        paths={paths}
        onAudioChange={(audio: VideoDraftAudio) =>
          update((current) => ({ ...current, audio }))
        }
      />

      <VolumeSheet
        visible={volumeVisible}
        onClose={() => setVolumeVisible(false)}
        draft={draft}
        paths={paths}
        onAudioChange={(audio: VideoDraftAudio) =>
          update((current) => ({ ...current, audio }))
        }
      />
    </View>
  );
}

function ToolButton({
  icon,
  label,
  testID,
  onPress,
  selected = false,
  disabled = false,
  accessibilityLabel,
}: {
  icon: IconName;
  label: string;
  testID: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  // E3: unselected tools sit on a dark scrim in both themes, so the
  // foreground must be near-white in both (dark:textPrimary light:onPrimary).
  // Selected tools use primary bg + onPrimary, which already contrasts.
  const fg = theme.name === "dark" ? "textPrimary" : "onPrimary";
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={[
        styles.tool,
        {
          backgroundColor: selected
            ? theme.color.primary
            : theme.color.overlay,
          borderRadius: theme.radius.full,
        },
      ]}
    >
      <Icon
        name={icon}
        size="md"
        color={selected ? "onPrimary" : fg}
        decorative
      />
      <Text
        variant="caption"
        color={selected ? "onPrimary" : fg}
        numberOfLines={1}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

function UtilityButton({
  label,
  testID,
  onPress,
  disabled = false,
  danger = false,
}: {
  label: string;
  testID: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  const theme = useTheme();
  const fg = theme.name === "dark" ? "textPrimary" : "onPrimary";
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={[
        styles.utility,
        {
          backgroundColor: theme.color.overlay,
          borderRadius: theme.radius.full,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Text
        variant="caption"
        color={danger ? "danger" : fg}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

const MEDIA_BACKGROUND = "black";

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: MEDIA_BACKGROUND,
  },
  scrimTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  chromeWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  toolbar: {
    position: "absolute",
    alignItems: "center",
  },
  nowPlaying: {
    position: "absolute",
    maxWidth: "62%",
  },
  nowPlayingPress: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tool: {
    width: 56,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 8,
  },
  bottomStack: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    gap: 8,
  },
  utilityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  utility: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  banner: {
    padding: 10,
    gap: 8,
  },
});

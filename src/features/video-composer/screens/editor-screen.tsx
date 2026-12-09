/**
 * E3 Editor hub (plan `schedule/video-editor-hub-plan.md`).
 *
 * TikTok-like single editor: one full-bleed Skia preview, vertical toolbar
 * on the right (Text / Sticker / Audio / Trim), trim as a toggled bottom
 * panel (exclusive, hidden by default). No Draw tool (legacy drawings still
 * render, removal only). No cover UI here — cover lives in Publish only.
 */

import * as Device from "expo-device";
import { Paths } from "expo-file-system";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ANALYTICS_EVENTS, trackEvent } from "@/shared/analytics";
import { t } from "@/shared/i18n";
import { hapticLight, hapticWarning } from "@/shared/lib/haptics";
import { Button, Icon, PressableScale, Text, useTheme } from "@/shared/ui";
import type { IconName } from "@/shared/ui";

import { EditorChrome } from "../chrome/editor-chrome";
import { AudioSheet } from "../components/audio-sheet";
import { OverlayCanvas } from "../components/overlay-canvas";
import { StickerSheet } from "../components/sticker-sheet";
import {
  DEFAULT_TEXT_INPUT,
  TextEditorSheet,
} from "../components/text-editor-sheet";
import { TrimPanel } from "../components/trim-panel";
import { useOverlayEditor } from "../hooks/use-overlay-editor";
import { VIDEO_MULTITRACK_AUDIO } from "../lib/audio-config";
import {
  enterEditorAudioSession,
  exitEditorAudioSession,
} from "../lib/audio-session";
import {
  SILENT_AUDIO,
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
import { clampPlayhead } from "../lib/trim";
import type { VideoDraft, VideoDraftAudio, VideoDraftTrim } from "../types";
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

  const [activePanel, setActivePanel] = useState<"trim" | null>(null);
  const [textSheet, setTextSheet] = useState<TextSheetState | null>(null);
  const [textSheetKey, setTextSheetKey] = useState(0);
  const [stickerVisible, setStickerVisible] = useState(false);
  const [audioVisible, setAudioVisible] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(draft.trim.startMs);
  const playerRef = useRef<{ seekTo: (time: number) => void } | null>(null);

  const paths = useMemo(
    () => draftPaths(Paths.document.uri, buildUserKey(draft.userId), draft.id),
    [draft.id, draft.userId],
  );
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

  // Playhead stays inside the trim window. Clamped at read time so no
  // effect-driven setState is needed; trim edits clamp immediately below.
  const clampedPlayhead = clampPlayhead(playheadMs, draft.trim);

  const composition = useMemo(() => {
    try {
      return buildComposition({
        sourcePath: draft.source.path,
        trim: draft.trim,
        audio: recordingVoice ? SILENT_AUDIO : draft.audio,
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
    recordingVoice,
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
      }),
    [draft.fit, editor.liveOverlays, resources],
  );

  const closePanels = (): void => {
    setActivePanel(null);
    setStickerVisible(false);
    setAudioVisible(false);
  };

  const toggleTrim = (): void => {
    void hapticLight();
    setStickerVisible(false);
    setAudioVisible(false);
    setActivePanel((current) => (current === "trim" ? null : "trim"));
  };

  const handleTrimChange = (trim: VideoDraftTrim): void => {
    setPlayheadMs((current) => clampPlayhead(current, trim));
    update((current) => ({ ...current, trim }));
  };

  const handleSelect = (id: string | null): void => {
    editor.select(id);
    if (id) void hapticLight();
  };

  const handleDelete = (): void => {
    if (!editor.selectedOverlay) return;
    void hapticWarning();
    editor.removeLayer(editor.selectedOverlay.id);
  };

  const openNewText = (): void => {
    closePanels();
    setTextSheet({ mode: "new", initial: { ...DEFAULT_TEXT_INPUT } });
    setTextSheetKey((key) => key + 1);
  };

  const openEditText = (id: string): void => {
    const layer = draft.overlays.text.find((item) => item.id === id);
    if (!layer) return;
    closePanels();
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
        opacity: input.opacity,
      });
    }
    setTextSheet(null);
  };

  const openStickers = (): void => {
    closePanels();
    setStickerVisible(true);
  };

  const openAudio = (): void => {
    closePanels();
    setAudioVisible(true);
  };

  const handleScrubStart = (): void => undefined;
  const handleScrubEnd = (): void => undefined;

  const handlePlayheadChange = (ms: number): void => {
    const clamped = clampPlayhead(ms, draft.trim);
    setPlayheadMs(clamped);
    const compositionTime = Math.max(0, (clamped - draft.trim.startMs) / 1000);
    try {
      playerRef.current?.seekTo(compositionTime);
    } catch {
      // Preview seek is best-effort; the draft trim is already updated.
    }
  };

  const hasDrawing = draft.overlays.drawing !== null;
  const trimActive = activePanel === "trim";

  return (
    <View testID="video-editor-screen" style={styles.root}>
      <OverlayCanvas
        composition={composition}
        drawFrame={drawFrame}
        width={stageWidth}
        height={stageHeight}
        fit={draft.fit}
        liveOverlays={editor.liveOverlays}
        selected={editor.selectedOverlay}
        accessibilityLabel={stageLabel}
        onSelect={handleSelect}
        onCommit={editor.commitLive}
        onEditText={openEditText}
        onPlayer={(player: { seekTo: (time: number) => void } | null) => {
          playerRef.current = player;
        }}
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
          icon="sticker"
          label={t("videoEdit.toolSticker")}
          testID="video-editor-tool-sticker"
          onPress={openStickers}
        />
        <ToolButton
          icon="music"
          label={t("videoEdit.toolAudio")}
          testID="video-editor-tool-audio"
          onPress={openAudio}
          selected={
            audioVisible ||
            draft.audio.music !== null ||
            draft.audio.voice !== null
          }
          disabled={!VIDEO_MULTITRACK_AUDIO}
        />
        <ToolButton
          icon="film"
          label={t("videoEdit.toolTrim")}
          testID="video-editor-tool-trim"
          onPress={toggleTrim}
          selected={trimActive}
        />
      </View>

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
        {trimActive ? (
          <TrimPanel
            source={draft.source}
            trim={draft.trim}
            playheadMs={clampedPlayhead}
            onTrimChange={handleTrimChange}
            onPlayheadChange={handlePlayheadChange}
            onScrubStart={handleScrubStart}
            onScrubEnd={handleScrubEnd}
            onClose={() => setActivePanel(null)}
          />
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
      />

      <StickerSheet
        visible={stickerVisible}
        onClose={() => setStickerVisible(false)}
        onSelect={(stickerId: string) => {
          editor.addSticker(stickerId);
          trackEvent(ANALYTICS_EVENTS.videoOverlayAdded, { kind: "sticker" });
        }}
      />

      <AudioSheet
        visible={audioVisible}
        onClose={() => setAudioVisible(false)}
        draft={draft}
        durationMs={compositionDurationMs}
        paths={paths}
        onAudioChange={(audio: VideoDraftAudio) =>
          update((current) => ({ ...current, audio }))
        }
        onRecordingChange={setRecordingVoice}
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
}: {
  icon: IconName;
  label: string;
  testID: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
}) {
  const theme = useTheme();
  // E3: unselected tools sit on a dark scrim in both themes, so the
  // foreground must be near-white in both (dark:textPrimary light:onPrimary).
  // Selected tools use primary bg + onPrimary, which already contrasts.
  const fg = theme.name === "dark" ? "textPrimary" : "onPrimary";
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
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

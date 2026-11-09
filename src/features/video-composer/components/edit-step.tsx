/**
 * Edit stage (VC2.2/VC2.3, spec §4.5).
 *
 * Stage preview + 5-tool bar: Text, Sticker, Draw, Audio (Phase 3), Fit.
 * Text and sticker layers support drag/pinch/rotate; double-tap edits text.
 * Undo/redo covers overlays and fit. Overlays are committed to the draft only
 * when a gesture or sheet finishes.
 */

import * as Device from "expo-device";
import { Paths } from "expo-file-system";
import { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ANALYTICS_EVENTS, trackEvent } from "@/shared/analytics";
import { t } from "@/shared/i18n";
import { hapticLight, hapticWarning } from "@/shared/lib/haptics";
import { Button, Icon, IconButton, Text, useTheme } from "@/shared/ui";
import type { IconName } from "@/shared/ui";

import { AudioSheet } from "./audio-sheet";
import { DrawCanvas } from "./draw-canvas";
import { OverlayCanvas } from "./overlay-canvas";
import { StickerSheet } from "./sticker-sheet";
import {
  DEFAULT_TEXT_INPUT,
  TextEditorSheet,
} from "./text-editor-sheet";
import { useOverlayEditor } from "../hooks/use-overlay-editor";
import { VIDEO_MULTITRACK_AUDIO } from "../lib/audio-config";
import {
  exitEditorAudioSession,
  enterEditorAudioSession,
} from "../lib/audio-session";
import {
  SILENT_AUDIO,
  buildComposition,
  createPreviewDrawFrame,
  ensureVideoMemoryConfigured,
  resolvePreviewMaxLongSide,
} from "../lib/composition";
import {
  OVERLAY_DRAW_COLORS,
  buildOverlayResources,
  getStickerAsset,
} from "../lib/overlay-assets";
import type { OverlayLimitCode } from "../lib/overlay-renderer";
import { buildUserKey, draftPaths } from "../lib/paths";
import type {
  VideoDraft,
  VideoDrawing,
  VideoTextOverlay,
} from "../types";
import type { NewTextOverlayInput } from "../hooks/use-overlay-editor";

const STAGE_PADDING = 24;
const TOOLBAR_AND_CHROME = 260;
const DRAW_WIDTHS = [0.003, 0.006, 0.012];

export type EditStepProps = {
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

function textSheetStateForLayer(layer: VideoTextOverlay): TextSheetState {
  return {
    mode: "edit",
    layerId: layer.id,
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
  };
}

export function EditStep({
  draft,
  update,
  onBack,
  onNext,
  onClose,
  saveErrorMessage = null,
  audioWarning = false,
}: EditStepProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const stageWidth = Math.max(
    120,
    Math.min(
      windowWidth - STAGE_PADDING,
      ((windowHeight - TOOLBAR_AND_CHROME) * 9) / 16,
    ),
  );
  const stageHeight = (stageWidth * 16) / 9;

  const editor = useOverlayEditor({
    overlays: draft.overlays,
    fit: draft.fit,
    onChange: (overlays) => update((current) => ({ ...current, overlays })),
    onFitChange: (fit) => update((current) => ({ ...current, fit })),
  });

  const [textSheet, setTextSheet] = useState<TextSheetState | null>(null);
  const [textSheetKey, setTextSheetKey] = useState(0);
  const [stickerVisible, setStickerVisible] = useState(false);
  const [drawMode, setDrawMode] = useState(false);
  const [drawColor, setDrawColor] = useState(OVERLAY_DRAW_COLORS[0].hex);
  const [drawWidth, setDrawWidth] = useState(DRAW_WIDTHS[1]);
  const [audioVisible, setAudioVisible] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);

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
    setTextSheet({ mode: "new", initial: { ...DEFAULT_TEXT_INPUT } });
    setTextSheetKey((key) => key + 1);
  };

  const openEditText = (id: string): void => {
    const layer = draft.overlays.text.find((item) => item.id === id);
    if (!layer) return;
    setTextSheet(textSheetStateForLayer(layer));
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

  const toggleDraw = (): void => {
    if (!drawMode && draft.overlays.drawing) {
      setDrawColor(draft.overlays.drawing.color);
      setDrawWidth(draft.overlays.drawing.width);
    }
    setDrawMode((value) => !value);
  };

  const addStroke = (points: { x: number; y: number }[]): void => {
    const current: VideoDrawing | null = draft.overlays.drawing;
    const base: VideoDrawing =
      current ?? {
        kind: "drawing",
        z: 0,
        color: drawColor,
        width: drawWidth,
        strokes: [],
      };
    editor.setDrawing({
      ...base,
      color: drawColor,
      width: drawWidth,
      strokes: [...base.strokes, { points }],
    });
    trackEvent(ANALYTICS_EVENTS.videoOverlayAdded, { kind: "stroke" });
  };

  const clearDrawing = (): void => {
    editor.setDrawing(null);
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + 4,
          paddingBottom: insets.bottom + 4,
          paddingHorizontal: STAGE_PADDING / 2,
        },
      ]}
    >
      <View style={styles.topBar}>
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("videoTrim.back")}
            onPress={onBack}
            testID="video-edit-back"
            style={styles.iconButton}
          >
            <Icon name="back" color="textInverse" decorative />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("videoComposer.close")}
            onPress={onClose}
            testID="video-edit-close"
            style={styles.iconButton}
          >
            <Icon name="close" size="sm" color="textTertiary" decorative />
          </Pressable>
        </View>

        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("videoEdit.undo")}
            accessibilityState={{ disabled: !editor.canUndo }}
            disabled={!editor.canUndo}
            onPress={editor.undo}
            testID="video-undo"
            style={styles.iconButton}
          >
            <Icon
              name="undo"
              color={editor.canUndo ? "textInverse" : "textTertiary"}
              decorative
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("videoEdit.redo")}
            accessibilityState={{ disabled: !editor.canRedo }}
            disabled={!editor.canRedo}
            onPress={editor.redo}
            testID="video-redo"
            style={styles.iconButton}
          >
            <Icon
              name="redo"
              color={editor.canRedo ? "textInverse" : "textTertiary"}
              decorative
            />
          </Pressable>
          {editor.selectedOverlay ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("videoEdit.deleteLayer")}
              onPress={handleDelete}
              testID="video-layer-delete"
              style={styles.iconButton}
            >
              <Icon name="trash" color="danger" decorative />
            </Pressable>
          ) : null}
        </View>

        <Button
          title={t("videoEdit.next")}
          size="sm"
          onPress={onNext}
          testID="video-edit-next"
        />
      </View>

      <View style={styles.stageWrap}>
        <View style={{ width: stageWidth }}>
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
          />
      {overlayCount > 0 ? (
        <View style={styles.layerList} testID="video-layer-list">
          <Text variant="caption" color="textTertiary">
            {t("videoEdit.layers")}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.layerRow}
          >
            {draft.overlays.text.map((layer) => (
              <View key={layer.id} style={styles.layerItem}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t("videoEdit.layerText")}: ${layer.text}`}
                  accessibilityState={{ selected: editor.selectedId === layer.id }}
                  onPress={() => handleSelect(layer.id)}
                  onLongPress={() => openEditText(layer.id)}
                  testID={`video-layer-item-${layer.id}`}
                  style={[
                    styles.layerChip,
                    {
                      backgroundColor:
                        editor.selectedId === layer.id
                          ? theme.color.primarySoft
                          : theme.color.surfaceMuted,
                      borderRadius: theme.radius.md,
                    },
                  ]}
                >
                  <Icon name="text" size="sm" color="textPrimary" decorative />
                  <Text
                    variant="caption"
                    color="textPrimary"
                    numberOfLines={1}
                    style={styles.layerLabel}
                  >
                    {layer.text}
                  </Text>
                </Pressable>
                <IconButton
                  icon="trash"
                  accessibilityLabel={t("videoEdit.deleteLayer")}
                  size="sm"
                  variant="danger"
                  onPress={() => {
                    void hapticWarning();
                    editor.removeLayer(layer.id);
                  }}
                  testID={`video-layer-delete-${layer.id}`}
                />
              </View>
            ))}
            {draft.overlays.stickers.map((layer) => {
              const asset = getStickerAsset(layer.stickerId);
              return (
                <View key={layer.id} style={styles.layerItem}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t("videoEdit.layerSticker")}: ${
                      asset?.name ?? layer.stickerId
                    }`}
                    accessibilityState={{
                      selected: editor.selectedId === layer.id,
                    }}
                    onPress={() => handleSelect(layer.id)}
                    testID={`video-layer-item-${layer.id}`}
                    style={[
                      styles.layerChip,
                      {
                        backgroundColor:
                          editor.selectedId === layer.id
                            ? theme.color.primarySoft
                            : theme.color.surfaceMuted,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    <Icon
                      name="sticker"
                      size="sm"
                      color="textPrimary"
                      decorative
                    />
                    <Text
                      variant="caption"
                      color="textPrimary"
                      numberOfLines={1}
                      style={styles.layerLabel}
                    >
                      {asset?.name ?? t("videoEdit.toolSticker")}
                    </Text>
                  </Pressable>
                  <IconButton
                    icon="trash"
                    accessibilityLabel={t("videoEdit.deleteLayer")}
                    size="sm"
                    variant="danger"
                    onPress={() => {
                      void hapticWarning();
                      editor.removeLayer(layer.id);
                    }}
                    testID={`video-layer-delete-${layer.id}`}
                  />
                </View>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {drawMode ? (
            <View style={StyleSheet.absoluteFill}>
              <DrawCanvas
                width={stageWidth}
                height={stageHeight}
                color={drawColor}
                strokeWidth={drawWidth * Math.min(stageWidth, stageHeight)}
                onStrokeComplete={addStroke}
              />
            </View>
          ) : null}
        </View>
      </View>

      {editor.error ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor: theme.color.dangerSoft,
              borderRadius: theme.radius.md,
            },
          ]}
          testID="video-overlay-error"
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

      {drawMode ? (
        <View style={styles.toolbar} testID="video-draw-toolbar">
          <View style={styles.row} testID="video-draw-color">
          {OVERLAY_DRAW_COLORS.map((choice) => (
            <Pressable
              key={choice.id}
              accessibilityRole="button"
              accessibilityState={{ selected: drawColor === choice.hex }}
              accessibilityLabel={t(`videoText.color_${choice.id}`)}
              onPress={() => setDrawColor(choice.hex)}
              hitSlop={6}
              testID={`video-draw-color-${choice.id}`}
              style={[
                styles.swatch,
                {
                  backgroundColor: choice.hex,
                  borderColor:
                    drawColor === choice.hex
                      ? theme.color.primary
                      : theme.color.borderStrong,
                },
              ]}
            />
          ))}
          </View>
          <View style={styles.row} testID="video-draw-width">
          {DRAW_WIDTHS.map((width, index) => (
            <Pressable
              key={width}
              accessibilityRole="button"
              accessibilityState={{ selected: drawWidth === width }}
              accessibilityLabel={`${t("videoDraw.width")} ${index + 1}`}
              onPress={() => setDrawWidth(width)}
              hitSlop={4}
              testID={`video-draw-width-${index}`}
              style={[
                styles.widthButton,
                {
                  backgroundColor:
                    drawWidth === width
                      ? theme.color.primary
                      : theme.color.surfaceMuted,
                  borderRadius: theme.radius.full,
                },
              ]}
            >
              <View
                style={{
                  width: 8 + index * 6,
                  height: 8 + index * 6,
                  borderRadius: theme.radius.full,
                  backgroundColor: theme.color.textInverse,
                }}
              />
            </Pressable>
          ))}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("videoDraw.clear")}
            onPress={clearDrawing}
            testID="video-draw-clear"
            style={styles.iconButton}
          >
            <Icon name="trash" color="textInverse" decorative />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("videoDraw.done")}
            onPress={toggleDraw}
            testID="video-draw-done"
            style={styles.iconButton}
          >
            <Icon name="check" color="success" decorative />
          </Pressable>
        </View>
      ) : (
        <View style={styles.toolbar}>
          <ToolButton
            icon="text"
            label={t("videoEdit.toolText")}
            testID="video-tool-text"
            onPress={openNewText}
          />
          <ToolButton
            icon="sticker"
            label={t("videoEdit.toolSticker")}
            testID="video-tool-sticker"
            onPress={() => setStickerVisible(true)}
          />
          <ToolButton
            icon="draw"
            label={t("videoEdit.toolDraw")}
            testID="video-tool-draw"
            onPress={toggleDraw}
            selected={drawMode}
          />
          <ToolButton
            icon="music"
            label={t("videoEdit.toolAudio")}
            testID="video-tool-audio"
            onPress={() => {
              setDrawMode(false);
              setAudioVisible(true);
            }}
            selected={
              audioVisible ||
              draft.audio.music !== null ||
              draft.audio.voice !== null
            }
            disabled={!VIDEO_MULTITRACK_AUDIO}
          />
          <ToolButton
            icon="crop"
            label={
              draft.fit === "cover"
                ? t("videoEdit.fitCover")
                : t("videoEdit.fitContain")
            }
            testID="video-tool-fit"
            onPress={editor.toggleFit}
            selected={draft.fit === "contain"}
          />
        </View>
      )}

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
        onSelect={(stickerId) => {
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
        onAudioChange={(audio) =>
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
  return (
    <Pressable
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
            : theme.color.surfaceMuted,
          borderRadius: theme.radius.md,
        },
      ]}
    >
      <Icon
        name={icon}
        size="md"
        color={selected ? "onPrimary" : disabled ? "textTertiary" : "textPrimary"}
        decorative
      />
      <Text
        variant="caption"
        color={selected ? "onPrimary" : disabled ? "textTertiary" : "textSecondary"}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "black",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  stageWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    paddingVertical: 8,
  },
  layerList: {
    gap: 4,
    paddingVertical: 4,
  },
  layerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  layerItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  layerChip: {
    minHeight: 44,
    maxWidth: 180,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
  },
  layerLabel: {
    flexShrink: 1,
  },
  tool: {
    flex: 1,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  swatch: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3,
  },
  widthButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  banner: {
    padding: 10,
    marginVertical: 4,
  },
});








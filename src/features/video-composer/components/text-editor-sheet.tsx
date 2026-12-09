/**
 * Text editor sheet (VC2.2, spec §4.6).
 *
 * Native page sheet with a multiline input (200 chars), 3 fonts, 6 colors,
 * 3 alignments, background pill toggle, and opacity 0.3–1. No font-size slider:
 * the layer is scaled by gesture instead. Done commits; Cancel reverts a new
 * layer (the parent never adds it until Done).
 */

import { Slider } from "@expo/ui/community/slider";
import { useState, type ReactNode } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "@/shared/i18n";
import { Button, Text, TextArea, useTheme } from "@/shared/ui";

import {
  OVERLAY_BACKGROUND_DEFAULT,
  OVERLAY_TEXT_COLORS,
  type OverlayColorChoice,
} from "../lib/overlay-assets";
import { clampTextOpacity, MIN_TEXT_OPACITY } from "../lib/overlay-renderer";
import { VIDEO_LIMITS } from "../lib/limits";
import type {
  VideoTextAlign,
  VideoTextFont,
} from "../types";
import type { NewTextOverlayInput } from "../hooks/use-overlay-editor";

const FONTS: { id: VideoTextFont; labelKey: string }[] = [
  { id: "sans", labelKey: "videoText.fontSans" },
  { id: "serif", labelKey: "videoText.fontSerif" },
  { id: "mono", labelKey: "videoText.fontMono" },
];

const ALIGNMENTS: { id: VideoTextAlign; labelKey: string }[] = [
  { id: "left", labelKey: "videoText.alignLeft" },
  { id: "center", labelKey: "videoText.alignCenter" },
  { id: "right", labelKey: "videoText.alignRight" },
];

export type TextEditorSheetProps = {
  visible: boolean;
  title: string;
  initial: NewTextOverlayInput;
  onCancel: () => void;
  onDone: (input: NewTextOverlayInput) => void;
};

export const DEFAULT_TEXT_INPUT: NewTextOverlayInput = {
  text: "",
  font: "sans",
  color: OVERLAY_TEXT_COLORS[0].hex,
  align: "center",
  background: true,
  backgroundColor: OVERLAY_BACKGROUND_DEFAULT,
};

export function TextEditorSheet({
  visible,
  title,
  initial,
  onCancel,
  onDone,
}: TextEditorSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(initial.text);
  const [font, setFont] = useState<VideoTextFont>(initial.font);
  const [color, setColor] = useState(initial.color);
  const [align, setAlign] = useState<VideoTextAlign>(initial.align);
  const [background, setBackground] = useState(initial.background);
  const [opacity, setOpacity] = useState(initial.opacity ?? 1);

  const canSave = text.trim().length > 0;

  const handleDone = (): void => {
    if (!canSave) return;
    onDone({
      text: text.slice(0, VIDEO_LIMITS.maxTextLength),
      font,
      color,
      align,
      background,
      backgroundColor: initial.backgroundColor,
      ["fontSize"]: initial.fontSize,
      opacity,
    });
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onCancel}
    >
      <KeyboardAvoidingView
        behavior="padding"
        automaticOffset
        style={[
          styles.root,
          {
            backgroundColor: theme.color.background,
            paddingTop: insets.top + theme.space[2],
            paddingBottom: insets.bottom + theme.space[2],
          },
        ]}
        testID="video-text-sheet"
      >
        <View style={styles.header}>
          <Button
            title={t("common.cancel")}
            variant="ghost"
            size="sm"
            onPress={onCancel}
            testID="video-text-cancel"
          />
          <Text variant="subtitle">{title}</Text>
          <Button
            title={t("videoText.done")}
            size="sm"
            disabled={!canSave}
            onPress={handleDone}
            testID="video-text-done"
          />
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.body,
            { gap: theme.space[4], padding: theme.space[4] },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <TextArea
            value={text}
            onChangeText={setText}
            autoFocus
            maxLength={VIDEO_LIMITS.maxTextLength}
            counter
            placeholder={t("videoText.placeholder")}
            testID="video-text-input"
          />

          <ControlGroup label={t("videoText.font")}>
            <View style={styles.row}>
              {FONTS.map((option) => (
                <View key={option.id} style={styles.flex}>
                  <Button
                    title={t(option.labelKey)}
                    size="sm"
                    variant={font === option.id ? "primary" : "secondary"}
                    onPress={() => setFont(option.id)}
                    testID={`video-text-font-${option.id}`}
                  />
                </View>
              ))}
            </View>
          </ControlGroup>

          <ControlGroup label={t("videoText.color")}>
            <View style={styles.row}>
              {OVERLAY_TEXT_COLORS.map((option) => (
                <ColorSwatch
                  key={option.id}
                  option={option}
                  selected={color === option.hex}
                  onSelect={() => setColor(option.hex)}
                />
              ))}
            </View>
          </ControlGroup>

          <ControlGroup label={t("videoText.align")}>
            <View style={styles.row}>
              {ALIGNMENTS.map((option) => (
                <View key={option.id} style={styles.flex}>
                  <Button
                    title={t(option.labelKey)}
                    size="sm"
                    variant={align === option.id ? "primary" : "secondary"}
                    onPress={() => setAlign(option.id)}
                    testID={`video-text-align-${option.id}`}
                  />
                </View>
              ))}
            </View>
          </ControlGroup>

          <ControlGroup label={t("videoText.background")}>
            <Button
              title={
                background
                  ? t("videoText.backgroundOn")
                  : t("videoText.backgroundOff")
              }
              size="sm"
              icon={background ? "check" : "close"}
              variant={background ? "primary" : "secondary"}
              onPress={() => setBackground((value) => !value)}
              testID="video-text-background"
            />
          </ControlGroup>

          <ControlGroup
            label={`${t("videoText.opacity")} ${Math.round(opacity * 100)}%`}
          >
            <Slider
              value={opacity}
              minimumValue={MIN_TEXT_OPACITY}
              maximumValue={1}
              step={0.05}
              minimumTrackTintColor={theme.color.primary}
              thumbTintColor={theme.color.primary}
              onValueChange={(value) =>
                setOpacity(clampTextOpacity(value))
              }
            />
          </ControlGroup>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ControlGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[2] }}>
      <Text variant="labelStrong">{label}</Text>
      {children}
    </View>
  );
}

function ColorSwatch({
  option,
  selected,
  onSelect,
}: {
  option: OverlayColorChoice;
  selected: boolean;
  onSelect: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={t(`videoText.color_${option.id}`)}
      onPress={onSelect}
      hitSlop={2}
      testID={`video-text-color-${option.id}`}
      style={[
        styles.swatch,
        {
          backgroundColor: option.hex,
          borderColor: selected
            ? theme.color.primary
            : theme.color.borderStrong,
        },
      ]}
    >
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  body: {
    paddingBottom: 48,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  flex: {
    flex: 1,
  },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
});








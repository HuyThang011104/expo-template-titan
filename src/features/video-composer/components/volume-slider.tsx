/**
 * Accessible 0..1 volume slider (VC3.2, native in E5).
 *
 * Native `@expo/ui` slider for the drag gesture (UISlider / Material3, 60fps
 * on the native thread) wrapped in an `adjustable` node so TalkBack/VoiceOver
 * adjust by 10% with increment/decrement actions. No JS-driven gesture
 * responders, no per-frame `setState` in JS.
 */

import { Slider } from "@expo/ui/community/slider";
import { StyleSheet, View } from "react-native";

import { t } from "@/shared/i18n";
import { Text, useTheme } from "@/shared/ui";

const STEP = 0.1;

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function roundToStep(value: number): number {
  // toFixed(2) kills binary float dust (e.g. 0.55 -> 0.6000000000000001)
  // so snapped volumes stay exact 10% steps in the draft.
  return clamp(Number((Math.round(value / STEP) * STEP).toFixed(2)));
}

export type VolumeSliderProps = {
  value: number;
  onChange: (value: number) => void;
  label: string;
  testID: string;
  disabled?: boolean;
};

export function VolumeSlider({
  value,
  onChange,
  label,
  testID,
  disabled = false,
}: VolumeSliderProps) {
  const theme = useTheme();
  const percent = Math.round(clamp(value) * 100);

  return (
    <View style={[styles.root, disabled ? styles.disabled : null]}>
      <View style={styles.header}>
        <Text variant="label" color="textSecondary">
          {label}
        </Text>
        <Text variant="caption" color="textTertiary">
          {`${percent}%`}
        </Text>
      </View>
      <View
        testID={testID}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: 100, now: percent }}
        accessibilityState={{ disabled }}
        accessibilityActions={[
          { name: "increment", label: t("videoAudio.increase") },
          { name: "decrement", label: t("videoAudio.decrease") },
        ]}
        onAccessibilityAction={(event) => {
          if (disabled) return;
          const next =
            event.nativeEvent.actionName === "increment"
              ? value + STEP
              : value - STEP;
          onChange(roundToStep(next));
        }}
      >
        <Slider
          value={clamp(value)}
          minimumValue={0}
          maximumValue={1}
          step={STEP}
          disabled={disabled}
          minimumTrackTintColor={theme.color.primary}
          maximumTrackTintColor={theme.color.surfaceMuted}
          thumbTintColor={theme.color.primary}
          onValueChange={(next) => onChange(roundToStep(next))}
          style={styles.slider}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 6,
  },
  disabled: {
    opacity: 0.5,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  slider: {
    height: 44,
  },
});

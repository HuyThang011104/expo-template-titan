/**
 * Accessible 0..1 volume slider (VC3.2). No external slider dependency:
 * drag with a PanResponder, adjust by 10% with VoiceOver/TalkBack actions.
 */

import { useEffect, useRef, useState } from "react";
import {
  PanResponder,
  StyleSheet,
  View,
  type PanResponderInstance,
} from "react-native";

import { t } from "@/shared/i18n";
import { Text, useTheme } from "@/shared/ui";

const STEP = 0.1;
const KNOB_SIZE = 22;

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function roundToStep(value: number): number {
  return clamp(Math.round(value / STEP) * STEP);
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
  const [width, setWidth] = useState(0);
  const [panResponder, setPanResponder] = useState<PanResponderInstance | null>(
    null,
  );
  const latest = useRef({ width, value, onChange, disabled });
  const grantValue = useRef(value);

  useEffect(() => {
    latest.current = { width, value, onChange, disabled };
  }, [disabled, onChange, value, width]);

  // Build the responder once; all live values are read from refs so a parent
  // re-render never tears down an in-flight gesture.
  useEffect(() => {
    const timer = setTimeout(() => {
      setPanResponder(
        PanResponder.create({
          onStartShouldSetPanResponder: () => !latest.current.disabled,
          onMoveShouldSetPanResponder: () => !latest.current.disabled,
          onPanResponderGrant: (event) => {
            const current = latest.current;
            if (current.width <= 0) return;
            grantValue.current = clamp(
              event.nativeEvent.locationX / current.width,
            );
            current.onChange(roundToStep(grantValue.current));
          },
          onPanResponderMove: (_event, gesture) => {
            const current = latest.current;
            if (current.width <= 0) return;
            current.onChange(
              roundToStep(grantValue.current + gesture.dx / current.width),
            );
          },
        }),
      );
    }, 0);
    return () => clearTimeout(timer);
  }, []);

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
        {...(panResponder?.panHandlers ?? {})}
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
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={styles.hitArea}
      >
        <View
          style={[
            styles.track,
            {
              backgroundColor: theme.color.surfaceMuted,
              borderRadius: theme.radius.full,
            },
          ]}
        >
          <View
            style={[
              styles.fill,
              {
                width: `${percent}%` as `${number}%`,
                backgroundColor: theme.color.primary,
                borderRadius: theme.radius.full,
              },
            ]}
          />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.knob,
            {
              left: `${percent}%` as `${number}%`,
              backgroundColor: theme.color.primary,
              borderColor: theme.color.background,
            },
          ]}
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
  hitArea: {
    height: 44,
    justifyContent: "center",
  },
  track: {
    height: 8,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
  },
  knob: {
    position: "absolute",
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    marginLeft: -KNOB_SIZE / 2,
    borderWidth: 2,
    borderRadius: KNOB_SIZE / 2,
  },
});

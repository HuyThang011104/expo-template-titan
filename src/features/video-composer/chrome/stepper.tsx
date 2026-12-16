import { StyleSheet, View } from "react-native";

import { Text, useTheme } from "@/shared/ui";

export type EditorStepperProps = {
  step: number;
  totalSteps: number;
  testID?: string;
};

/**
 * E1 chrome foundation (plan `schedule/video-editor-hub-plan.md`).
 * TikTok-like hub shows one step at a time; the stepper is the only
 * place that tells the user where they are (Capture / Editor / Publish).
 * Color + shape + label, never color alone.
 */
export function EditorStepper({ step, totalSteps, testID }: EditorStepperProps) {
  const theme = useTheme();
  const safeStep = Math.min(Math.max(1, step), Math.max(1, totalSteps));
  const safeTotal = Math.max(1, totalSteps);

  return (
    <View
      testID={testID ?? "video-editor-stepper"}
      accessibilityRole="text"
      accessibilityLabel={`Step ${safeStep} of ${safeTotal}`}
      style={styles.root}
    >
      <View style={styles.dots}>
        {Array.from({ length: safeTotal }, (_, index) => {
          const active = index + 1 === safeStep;
          const done = index + 1 < safeStep;
          return (
            <View
              key={index}
              style={[
                styles.dot,
                {
                  width: active ? 20 : 6,
                  backgroundColor: active
                    ? theme.color.primary
                    : done
                      ? theme.color.textSecondary
                      : theme.color.borderStrong,
                  borderRadius: theme.radius.full,
                },
              ]}
            />
          );
        })}
      </View>
      <Text variant="caption" color="textSecondary">
        {`${safeStep}/${safeTotal}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dots: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  dot: {
    height: 6,
  },
});

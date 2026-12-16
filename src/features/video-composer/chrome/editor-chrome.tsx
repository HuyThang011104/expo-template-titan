import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, IconButton, useTheme } from "@/shared/ui";

import { EditorStepper } from "./stepper";

export type EditorChromeProps = {
  title: string;
  step: number;
  totalSteps: number;
  onBack: () => void;
  backLabel: string;
  backDisabled?: boolean;
  onClose?: () => void;
  closeLabel?: string;
  closeDisabled?: boolean;
  onNext: () => void;
  nextTitle: string;
  nextDisabled?: boolean;
  nextLoading?: boolean;
  testID?: string;
};

/**
 * E1 shared top chrome for Trim/Edit/Publish.
 * One row: [back?/close] [title + stepper] [next/post].
 * Translucent over preview; the scrim behind text is owned by the caller
 * (full-bleed preview) so this component stays token-only.
 */
export function EditorChrome({
  title,
  step,
  totalSteps,
  onBack,
  backLabel,
  backDisabled = false,
  onClose,
  closeLabel,
  closeDisabled = false,
  onNext,
  nextTitle,
  nextDisabled = false,
  nextLoading = false,
  testID,
}: EditorChromeProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      testID={testID ?? "video-editor-chrome"}
      style={[
        styles.root,
        {
          paddingTop: Math.max(insets.top, 8),
          paddingHorizontal: theme.space[4],
          gap: theme.space[2],
        },
      ]}
    >
      <View style={styles.side}>
        <IconButton
          icon="back"
          accessibilityLabel={backLabel}
          onPress={onBack}
          disabled={backDisabled}
          testID="video-editor-back"
        />
        {onClose ? (
          <IconButton
            icon="close"
            accessibilityLabel={closeLabel ?? "Close"}
            onPress={onClose}
            disabled={closeDisabled}
            testID="video-editor-close"
          />
        ) : null}
      </View>
      <View style={styles.center}>
        <EditorStepper step={step} totalSteps={totalSteps} />
      </View>
      <View style={styles.sideRight}>
        <Button
          title={nextTitle}
          accessibilityLabel={`${nextTitle}, ${title}`}
          size="sm"
          disabled={nextDisabled}
          loading={nextLoading}
          onPress={onNext}
          testID="video-editor-next"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 8,
  },
  side: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: 88,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  sideRight: {
    minWidth: 88,
    alignItems: "flex-end",
    justifyContent: "center",
  },
});

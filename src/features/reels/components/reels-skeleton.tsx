import { StyleSheet, View } from "react-native";

import { Skeleton, useTheme } from "@/shared/ui";

/** Fullscreen loading placeholder for the first reels page (R1). */
export function ReelsSkeleton({ testID = "reels-skeleton" }: { testID?: string }) {
  const theme = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.root, { backgroundColor: theme.color.background }]}
      accessibilityLabel="Loading reels"
    >
      <Skeleton style={styles.video} />
      <View style={styles.bottom}>
        <Skeleton style={styles.caption} />
        <Skeleton style={styles.captionShort} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
  },
  video: {
    ...StyleSheet.absoluteFill,
  },
  bottom: {
    padding: 16,
    gap: 8,
  },
  caption: {
    height: 16,
    width: "70%",
  },
  captionShort: {
    height: 16,
    width: "40%",
  },
});

/**
 * NowPlaying bar — P2 TikTok-lite (spec §4.7).
 *
 * Persistent "♪ title • duration [Đổi] [X]" pill. It stays visible after the
 * picker closes so the track name is always on screen; Đổi reopens the
 * picker, X removes the draft copy. Rendered outside the export canvas, so
 * it never reaches the MP4.
 */

import { StyleSheet, View } from "react-native";

import { t } from "@/shared/i18n";
import { Icon, PressableScale, Text, useTheme } from "@/shared/ui";

import { formatClock } from "../lib/format";

export type NowPlayingBarProps = {
  trackName: string;
  durationMs: number;
  onChange: () => void;
  onRemove: () => void;
  testID?: string;
};

export function NowPlayingBar({
  trackName,
  durationMs,
  onChange,
  onRemove,
  testID = "video-editor-now-playing",
}: NowPlayingBarProps) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: theme.color.overlay,
          borderRadius: theme.radius.full,
        },
      ]}
      testID={testID}
    >
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={trackName}
        onPress={onChange}
        testID="video-editor-now-playing-open"
        style={styles.main}
      >
        <Icon name="music" size="sm" color="textInverse" decorative />
        <Text variant="caption" color="textInverse" numberOfLines={1}>
          {`${trackName} • ${formatClock(durationMs)}`}
        </Text>
      </PressableScale>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t("videoAudio.change")}
        onPress={onChange}
        testID="video-editor-now-playing-change"
        style={styles.action}
      >
        <Text variant="caption" color="textInverse">
          {t("videoAudio.change")}
        </Text>
      </PressableScale>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t("videoAudio.remove")}
        onPress={onRemove}
        testID="video-editor-now-playing-remove"
        style={styles.action}
      >
        <Icon name="close" size="sm" color="textInverse" decorative />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "72%",
    paddingRight: 4,
  },
  main: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  action: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
});

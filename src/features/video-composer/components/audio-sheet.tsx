/**
 * Audio sheet — deprecated P2 TikTok-lite shim (spec §4.7 / §8).
 *
 * P2 split this into `MusicPickerSheet` (catalog + preview) and
 * `VolumeSheet` (2 volumes + mute + clip warning). This wrapper keeps the
 * old single-sheet entry point — and its testIDs — working by composing
 * `MusicPickerContent` + `VolumeContent` in one sheet. New code should use
 * the two sheets directly from the editor toolbar.
 */

import { ScrollView, StyleSheet } from "react-native";

import { t } from "@/shared/i18n";
import { Button, Sheet, Text, useTheme } from "@/shared/ui";

import { useDraftMusic } from "../hooks/use-draft-music";
import { VIDEO_MULTITRACK_AUDIO } from "../lib/audio-config";
import type { VideoDraftPaths } from "../lib/paths";
import type { VideoDraft, VideoDraftAudio } from "../types";
import { MusicPickerContent } from "./music-picker-sheet";
import { VolumeContent } from "./volume-sheet";

export type AudioSheetProps = {
  visible: boolean;
  onClose: () => void;
  draft: VideoDraft;
  /** Trimmed composition duration (kept for compat; voice removed in P0). */
  durationMs: number;
  paths: VideoDraftPaths;
  onAudioChange: (audio: VideoDraftAudio) => void;
};

export function AudioSheet({
  visible,
  onClose,
  draft,
  durationMs,
  paths,
  onAudioChange,
}: AudioSheetProps) {
  void durationMs;
  const theme = useTheme();
  const music = useDraftMusic({ draft, paths, onAudioChange });

  const handleClose = (): void => {
    music.closePreview();
    onClose();
  };

  if (!VIDEO_MULTITRACK_AUDIO) {
    return (
      <Sheet
        visible={visible}
        onClose={handleClose}
        title={t("videoAudio.title")}
        testID="video-audio-sheet"
      >
        <Text variant="body" color="textSecondary">
          {t("videoAudio.unavailable")}
        </Text>
      </Sheet>
    );
  }

  return (
    <Sheet
      visible={visible}
      onClose={handleClose}
      title={t("videoAudio.title")}
      testID="video-audio-sheet"
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ gap: theme.space[4] }}
        keyboardShouldPersistTaps="handled"
      >
        <MusicPickerContent draft={draft} music={music} />
        <VolumeContent draft={draft} music={music} />
        <Button
          title={t("videoAudio.done")}
          variant="secondary"
          onPress={handleClose}
          testID="video-audio-done"
        />
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    maxHeight: 560,
  },
});

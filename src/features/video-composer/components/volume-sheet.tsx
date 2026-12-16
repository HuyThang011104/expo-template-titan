/**
 * Volume sheet — P2 TikTok-lite (spec §4.7 / §8.1).
 *
 * Two large native sliders (original + music) with percent labels, one-tap
 * mute toggles that restore the previous level, and a clip warning when the
 * summed volumes pass `MAX_TOTAL_VOLUME_WARNING`. Volumes only warn — the
 * mix is never auto-normalized, so preview matches export.
 */

import { ScrollView, StyleSheet, View } from "react-native";

import { t } from "@/shared/i18n";
import { Button, Sheet, Text, useTheme } from "@/shared/ui";

import type { UseDraftMusicResult } from "../hooks/use-draft-music";
import { useDraftMusic } from "../hooks/use-draft-music";
import type { VideoDraftPaths } from "../lib/paths";
import type { VideoDraft, VideoDraftAudio } from "../types";
import { VolumeSlider } from "./volume-slider";

export type VolumeSheetProps = {
  visible: boolean;
  onClose: () => void;
  draft: VideoDraft;
  paths: VideoDraftPaths;
  onAudioChange: (audio: VideoDraftAudio) => void;
};

export type VolumeContentProps = {
  draft: VideoDraft;
  music: UseDraftMusicResult;
};

export function VolumeContent({ draft, music }: VolumeContentProps) {
  const theme = useTheme();
  const originalMuted = draft.audio.originalVolume <= 0;
  const musicMuted = (draft.audio.music?.volume ?? 0) <= 0;

  return (
    <View style={{ gap: theme.space[4] }}>
      {draft.source.hasAudio ? (
        <View style={{ gap: theme.space[2] }}>
          <VolumeSlider
            label={t("videoAudio.original")}
            value={draft.audio.originalVolume}
            onChange={music.changeOriginalVolume}
            testID="video-audio-original-volume"
          />
          <Button
            title={
              originalMuted
                ? t("videoAudio.unmute")
                : t("videoAudio.mute")
            }
            size="sm"
            variant="secondary"
            onPress={music.toggleMuteOriginal}
            testID="video-original-mute"
          />
        </View>
      ) : (
        <Text variant="caption" color="textTertiary">
          {t("videoAudio.noOriginal")}
        </Text>
      )}

      {draft.audio.music ? (
        <View style={{ gap: theme.space[2] }}>
          <VolumeSlider
            label={t("videoAudio.musicVolume")}
            value={draft.audio.music.volume}
            onChange={music.changeMusicVolume}
            testID="video-music-volume"
          />
          <Button
            title={musicMuted ? t("videoAudio.unmute") : t("videoAudio.mute")}
            size="sm"
            variant="secondary"
            onPress={music.toggleMuteMusic}
            testID="video-music-mute"
          />
        </View>
      ) : (
        <Text variant="caption" color="textTertiary" testID="video-no-music">
          {t("videoAudio.noMusic")}
        </Text>
      )}

      {draft.audio.voice ? (
        <Text variant="caption" color="warning" testID="video-voice-legacy">
          {t("videoAudio.voiceLegacy")}
        </Text>
      ) : null}

      {music.isClipping ? (
        <Text variant="caption" color="warning" testID="video-audio-warning">
          {t("videoAudio.clipWarning")}
        </Text>
      ) : null}
    </View>
  );
}

export function VolumeSheet({
  visible,
  onClose,
  draft,
  paths,
  onAudioChange,
}: VolumeSheetProps) {
  const theme = useTheme();
  const music = useDraftMusic({ draft, paths, onAudioChange });

  const handleClose = (): void => {
    music.closePreview();
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={handleClose}
      title={t("videoAudio.volumeTitle")}
      testID="video-volume-sheet"
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ gap: theme.space[4] }}
        keyboardShouldPersistTaps="handled"
      >
        <VolumeContent draft={draft} music={music} />
        <Button
          title={t("videoAudio.done")}
          variant="secondary"
          onPress={handleClose}
          testID="video-volume-done"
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

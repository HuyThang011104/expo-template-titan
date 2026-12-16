/**
 * Music picker sheet — P2 TikTok-lite (spec §4.7 / §8.2).
 *
 * Bundled 10-track catalog with persistent check, tap-to-preview-now, and
 * remove. Selecting a track copies it into the draft; both preview and
 * export read that copy, so closing the sheet never loses the track name —
 * the NowPlaying bar keeps showing it.
 */

import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";

import { t } from "@/shared/i18n";
import { Button, Icon, Sheet, Text, useTheme } from "@/shared/ui";

import { useDraftMusic, type UseDraftMusicResult } from "../hooks/use-draft-music";
import { formatClock } from "../lib/format";
import type { VideoDraftPaths } from "../lib/paths";
import { MUSIC_CATALOG } from "../lib/music-catalog";
import type { VideoDraft, VideoDraftAudio } from "../types";

export type MusicPickerSheetProps = {
  visible: boolean;
  onClose: () => void;
  draft: VideoDraft;
  paths: VideoDraftPaths;
  onAudioChange: (audio: VideoDraftAudio) => void;
};

export type MusicPickerContentProps = {
  draft: VideoDraft;
  music: UseDraftMusicResult;
};

function audioErrorMessage(code: string, fallback: string): string {
  const translated = t(`videoAudio.errors.${code}`);
  return translated === `videoAudio.errors.${code}` ? fallback : translated;
}

export function MusicPickerContent({ draft, music }: MusicPickerContentProps) {
  const theme = useTheme();

  return (
    <View style={{ gap: theme.space[2] }}>
      <View style={styles.sectionHeader}>
        <Text variant="labelStrong">{t("videoAudio.music")}</Text>
        <Text variant="caption" color="textTertiary">
          {t("videoAudio.musicHint")}
        </Text>
      </View>

      <ScrollView
        style={styles.catalog}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        testID="video-music-list"
      >
        <View style={{ gap: theme.space[1] }}>
          {MUSIC_CATALOG.map((track) => {
            const selected = draft.audio.music?.trackId === track.id;
            return (
              <Pressable
                key={track.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${track.title}, ${track.artist}`}
                disabled={music.copyingTrackId !== null}
                onPress={() => {
                  void music.selectTrack(track);
                }}
                testID={`video-music-track-${track.id}`}
                style={[
                  styles.trackRow,
                  {
                    backgroundColor: selected
                      ? theme.color.primarySoft
                      : theme.color.surfaceMuted,
                    borderRadius: theme.radius.md,
                  },
                ]}
              >
                <View
                  style={[
                    styles.artwork,
                    {
                      backgroundColor: theme.color[track.color],
                      borderRadius: theme.radius.sm,
                    },
                  ]}
                />
                <View style={styles.trackInfo}>
                  <Text variant="labelStrong" numberOfLines={1}>
                    {track.title}
                  </Text>
                  <Text variant="caption" color="textTertiary">
                    {track.artist}
                  </Text>
                </View>
                <Text variant="caption" color="textTertiary">
                  {music.copyingTrackId === track.id
                    ? t("videoAudio.adding")
                    : formatClock(track.durationMs)}
                </Text>
                {selected ? (
                  <Icon name="check" size="sm" color="primary" decorative />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {draft.audio.music ? (
        <View style={styles.previewRow}>
          <Button
            title={
              music.isPreviewing
                ? t("videoAudio.stopPreview")
                : t("videoAudio.preview")
            }
            size="sm"
            variant="secondary"
            onPress={music.previewSelected}
            testID="video-music-preview"
          />
          <Button
            title={t("videoAudio.remove")}
            size="sm"
            variant="ghost"
            onPress={() => {
              void music.removeMusic();
            }}
            testID="video-music-remove"
          />
        </View>
      ) : null}

      {music.audioError ? (
        <Text variant="caption" color="danger" testID="video-audio-error">
          {audioErrorMessage(music.audioError.code, music.audioError.message)}
        </Text>
      ) : null}
    </View>
  );
}

export function MusicPickerSheet({
  visible,
  onClose,
  draft,
  paths,
  onAudioChange,
}: MusicPickerSheetProps) {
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
      title={t("videoAudio.pickerTitle")}
      testID="video-music-sheet"
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ gap: theme.space[4] }}
        keyboardShouldPersistTaps="handled"
      >
        <MusicPickerContent draft={draft} music={music} />
        <Button
          title={t("videoAudio.done")}
          variant="secondary"
          onPress={handleClose}
          testID="video-music-done"
        />
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    maxHeight: 560,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
  },
  catalog: {
    maxHeight: 320,
  },
  trackRow: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  artwork: {
    width: 36,
    height: 36,
  },
  trackInfo: {
    flex: 1,
  },
  previewRow: {
    flexDirection: "row",
    gap: 8,
  },
});

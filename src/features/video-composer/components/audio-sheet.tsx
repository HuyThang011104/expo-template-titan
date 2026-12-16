/**
 * Audio sheet — P0 TikTok-lite (spec §4.7 / §8).
 *
 * Original volume + the 10-track bundled catalog with a local preview.
 * Voice-over UI was removed in P0 (scope: Text + Music + 2 volumes).
 * Selecting a track copies the asset into the draft; all playback and
 * export then read that copy. `VIDEO_MULTITRACK_AUDIO` hides music if
 * the audio acceptance gate ever fails. Legacy voice tracks still parse
 * and export, but the UI no longer creates them.
 */

import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";

import { ANALYTICS_EVENTS, trackEvent } from "@/shared/analytics";
import { t } from "@/shared/i18n";
import { Button, Icon, Sheet, Text, useTheme } from "@/shared/ui";

import {
  MAX_TOTAL_VOLUME_WARNING,
  VIDEO_MULTITRACK_AUDIO,
} from "../lib/audio-config";
import {
  importMusicTrack,
  removeAudioFile,
} from "../lib/audio-files";
import { asVideoComposerError, type VideoComposerError } from "../lib/errors";
import { formatClock } from "../lib/format";
import type { VideoDraftPaths } from "../lib/paths";
import {
  MUSIC_CATALOG,
  clampVolume,
  type MusicTrack,
} from "../lib/music-catalog";
import type {
  VideoDraft,
  VideoDraftAudio,
} from "../types";
import { VolumeSlider } from "./volume-slider";

function errorMessage(error: VideoComposerError): string {
  const key = `videoAudio.errors.${error.code}`;
  const translated = t(key);
  return translated === key ? error.message : translated;
}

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
  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);

  const [audioError, setAudioError] = useState<VideoComposerError | null>(null);
  const [copyingTrackId, setCopyingTrackId] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);

  // Closing the sheet stops external systems. Resetting local preview state is
  // done by the close handlers, not from an effect (no cascading renders).
  useEffect(() => {
    if (visible) return;
    player.pause();
  }, [player, visible]);

  const handleClose = (): void => {
    player.pause();
    setPreviewingId(null);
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

  const stopPreview = (): void => {
    player.pause();
    setPreviewingId(null);
  };

  const togglePreview = (): void => {
    const music = draft.audio.music;
    if (!music) return;
    if (previewingId === music.trackId && status.playing) {
      stopPreview();
      return;
    }
    try {
      // Preview the draft copy so it matches export (spec §8.2).
      player.replace(music.path);
      player.play();
      setPreviewingId(music.trackId);
    } catch {
      setAudioError(asVideoComposerError(null, "MUSIC_COPY_FAILED"));
    }
  };

  const selectTrack = async (track: MusicTrack): Promise<void> => {
    if (copyingTrackId) return;
    stopPreview();
    setAudioError(null);
    setCopyingTrackId(track.id);
    try {
      const music = await importMusicTrack(track.id, paths.music, {
        hasVoice: draft.audio.voice !== null,
        volume: draft.audio.music?.volume,
      });
      onAudioChange({ ...draft.audio, music });
      trackEvent(ANALYTICS_EVENTS.videoMusicSelected, { trackId: track.id });
    } catch (failure) {
      setAudioError(asVideoComposerError(failure, "MUSIC_COPY_FAILED"));
    } finally {
      setCopyingTrackId(null);
    }
  };

  const removeMusic = async (): Promise<void> => {
    stopPreview();
    await removeAudioFile(paths.music);
    onAudioChange({ ...draft.audio, music: null });
  };

  const changeOriginalVolume = (value: number): void => {
    onAudioChange({
      ...draft.audio,
      originalVolume: clampVolume(value),
    });
  };

  const changeMusicVolume = (value: number): void => {
    const music = draft.audio.music;
    if (!music) return;
    onAudioChange({
      ...draft.audio,
      music: { ...music, volume: clampVolume(value) },
    });
  };

  // P0: legacy voice tracks still count toward clipping so old drafts warn
  // correctly, but the UI no longer edits them.
  const totalVolume =
    (draft.source.hasAudio ? draft.audio.originalVolume : 0) +
    (draft.audio.music?.volume ?? 0) +
    (draft.audio.voice?.volume ?? 0);
  const isPreviewing = previewingId !== null && status.playing;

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
        {draft.source.hasAudio ? (
          <VolumeSlider
            label={t("videoAudio.original")}
            value={draft.audio.originalVolume}
            onChange={changeOriginalVolume}
            testID="video-audio-original-volume"
          />
        ) : (
          <Text variant="caption" color="textTertiary">
            {t("videoAudio.noOriginal")}
          </Text>
        )}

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
                    disabled={copyingTrackId !== null}
                    onPress={() => {
                      void selectTrack(track);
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
                      {copyingTrackId === track.id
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
                  isPreviewing
                    ? t("videoAudio.stopPreview")
                    : t("videoAudio.preview")
                }
                size="sm"
                variant="secondary"
                onPress={togglePreview}
                testID="video-music-preview"
              />
              {draft.audio.music ? (
                <Button
                  title={t("videoAudio.remove")}
                  size="sm"
                  variant="ghost"
                  onPress={() => {
                    void removeMusic();
                  }}
                  testID="video-music-remove"
                />
              ) : null}
            </View>
          ) : null}

          {draft.audio.music ? (
            <VolumeSlider
              label={t("videoAudio.musicVolume")}
              value={draft.audio.music.volume}
              onChange={changeMusicVolume}
              testID="video-music-volume"
            />
          ) : null}
        </View>

        {draft.audio.voice ? (
          <Text variant="caption" color="warning" testID="video-voice-legacy">
            {t("videoAudio.voiceLegacy")}
          </Text>
        ) : null}

        {totalVolume > MAX_TOTAL_VOLUME_WARNING ? (
          <Text variant="caption" color="warning" testID="video-audio-warning">
            {t("videoAudio.clipWarning")}
          </Text>
        ) : null}

        {audioError ? (
          <Text variant="caption" color="danger" testID="video-audio-error">
            {errorMessage(audioError)}
          </Text>
        ) : null}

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
  sectionHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
  },
  catalog: {
    maxHeight: 240,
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



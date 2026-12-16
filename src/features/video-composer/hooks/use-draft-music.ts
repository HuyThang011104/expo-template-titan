/**
 * Shared draft-music logic for P2 TikTok-lite (spec §4.7 / §8).
 *
 * `MusicPickerSheet` and `VolumeSheet` both use this hook so the two sheets
 * never diverge: catalog copy into the draft, draft-copy preview (the same
 * file export reads), mute toggles, and the clipping total. Voice-over UI
 * was removed in P0; legacy voice tracks still parse, count toward the clip
 * total, and are kept on export — the UI just never edits them.
 */

import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useCallback, useRef, useState } from "react";

import { ANALYTICS_EVENTS, trackEvent } from "@/shared/analytics";

import {
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_ORIGINAL_VOLUME,
  MAX_TOTAL_VOLUME_WARNING,
} from "../lib/audio-config";
import { importMusicTrack, removeAudioFile } from "../lib/audio-files";
import { asVideoComposerError, type VideoComposerError } from "../lib/errors";
import { clampVolume, type MusicTrack } from "../lib/music-catalog";
import type { VideoDraftPaths } from "../lib/paths";
import type { VideoDraft, VideoDraftAudio } from "../types";

export type UseDraftMusicOptions = {
  draft: VideoDraft;
  paths: VideoDraftPaths;
  onAudioChange: (audio: VideoDraftAudio) => void;
};

export type UseDraftMusicResult = {
  audioError: VideoComposerError | null;
  copyingTrackId: string | null;
  previewingId: string | null;
  isPreviewing: boolean;
  totalVolume: number;
  isClipping: boolean;
  previewSelected: () => void;
  stopPreview: () => void;
  /** Copies the track into the draft and auto-plays the draft copy. */
  selectTrack: (track: MusicTrack) => Promise<void>;
  removeMusic: () => Promise<void>;
  changeOriginalVolume: (value: number) => void;
  changeMusicVolume: (value: number) => void;
  toggleMuteOriginal: () => void;
  toggleMuteMusic: () => void;
  closePreview: () => void;
};

export function useDraftMusic({
  draft,
  paths,
  onAudioChange,
}: UseDraftMusicOptions): UseDraftMusicResult {
  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);

  const [audioError, setAudioError] = useState<VideoComposerError | null>(null);
  const [copyingTrackId, setCopyingTrackId] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);

  // Last non-zero volumes so unmute restores what the user had. The refs
  // are only written from event handlers below, never during render.
  const lastOriginalRef = useRef<number>(
    draft.audio.originalVolume > 0
      ? draft.audio.originalVolume
      : DEFAULT_ORIGINAL_VOLUME,
  );
  const lastMusicRef = useRef<number>(
    (draft.audio.music?.volume ?? 0) > 0
      ? (draft.audio.music?.volume ?? DEFAULT_MUSIC_VOLUME)
      : DEFAULT_MUSIC_VOLUME,
  );

  const stopPreview = useCallback(() => {
    player.pause();
    setPreviewingId(null);
  }, [player]);

  const closePreview = useCallback(() => {
    player.pause();
    setPreviewingId(null);
  }, [player]);

  const playDraftCopy = useCallback(
    (trackId: string, path: string) => {
      try {
        player.replace(path);
        player.play();
        setPreviewingId(trackId);
      } catch {
        setAudioError(asVideoComposerError(null, "MUSIC_COPY_FAILED"));
      }
    },
    [player],
  );

  const previewSelected = useCallback(() => {
    const music = draft.audio.music;
    if (!music) return;
    if (previewingId === music.trackId && status.playing) {
      stopPreview();
      return;
    }
    // Preview the draft copy so it matches export (spec §8.2).
    playDraftCopy(music.trackId, music.path);
  }, [draft.audio.music, playDraftCopy, previewingId, status.playing, stopPreview]);

  const selectTrack = useCallback(
    async (track: MusicTrack): Promise<void> => {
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
        // P2 TikTok-lite: tap a row and hear it right away.
        playDraftCopy(music.trackId, music.path);
      } catch (failure) {
        setAudioError(asVideoComposerError(failure, "MUSIC_COPY_FAILED"));
      } finally {
        setCopyingTrackId(null);
      }
    },
    [
      copyingTrackId,
      draft.audio,
      onAudioChange,
      paths.music,
      playDraftCopy,
      stopPreview,
    ],
  );

  const removeMusic = useCallback(async (): Promise<void> => {
    stopPreview();
    await removeAudioFile(paths.music);
    onAudioChange({ ...draft.audio, music: null });
  }, [draft.audio, onAudioChange, paths.music, stopPreview]);

  const changeOriginalVolume = useCallback(
    (value: number): void => {
      const next = clampVolume(value);
      if (next > 0) lastOriginalRef.current = next;
      onAudioChange({
        ...draft.audio,
        originalVolume: next,
      });
    },
    [draft.audio, onAudioChange],
  );

  const changeMusicVolume = useCallback(
    (value: number): void => {
      const music = draft.audio.music;
      if (!music) return;
      const next = clampVolume(value);
      if (next > 0) lastMusicRef.current = next;
      onAudioChange({
        ...draft.audio,
        music: { ...music, volume: next },
      });
    },
    [draft.audio, onAudioChange],
  );

  const toggleMuteOriginal = useCallback((): void => {
    if (draft.audio.originalVolume > 0) {
      onAudioChange({ ...draft.audio, originalVolume: 0 });
    } else {
      onAudioChange({
        ...draft.audio,
        originalVolume: lastOriginalRef.current,
      });
    }
  }, [draft.audio, onAudioChange]);

  const toggleMuteMusic = useCallback((): void => {
    const music = draft.audio.music;
    if (!music) return;
    if (music.volume > 0) {
      onAudioChange({ ...draft.audio, music: { ...music, volume: 0 } });
    } else {
      onAudioChange({
        ...draft.audio,
        music: { ...music, volume: lastMusicRef.current },
      });
    }
  }, [draft.audio, onAudioChange]);

  // P2: legacy voice tracks still count toward clipping so old drafts warn
  // correctly, but no UI edits them.
  const totalVolume =
    (draft.source.hasAudio ? draft.audio.originalVolume : 0) +
    (draft.audio.music?.volume ?? 0) +
    (draft.audio.voice?.volume ?? 0);

  return {
    audioError,
    copyingTrackId,
    previewingId,
    isPreviewing: previewingId !== null && status.playing,
    totalVolume,
    isClipping: totalVolume > MAX_TOTAL_VOLUME_WARNING,
    previewSelected,
    stopPreview,
    selectTrack,
    removeMusic,
    changeOriginalVolume,
    changeMusicVolume,
    toggleMuteOriginal,
    toggleMuteMusic,
    closePreview,
  };
}

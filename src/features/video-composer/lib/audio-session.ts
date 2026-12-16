/**
 * Editor audio session (VC3.2, spec §8.3).
 *
 * The editor needs playback in silent mode and a recording-capable session.
 * Leaving the editor restores a plain playback session. No background audio
 * mode is requested. Failures are non-fatal: the sheet still opens.
 */

import { setAudioModeAsync, type AudioMode } from "expo-audio";

export const EDITOR_AUDIO_MODE: Partial<AudioMode> = {
  playsInSilentMode: true,
  allowsRecording: true,
  shouldPlayInBackground: false,
  allowsBackgroundRecording: false,
};

export const DEFAULT_AUDIO_MODE: Partial<AudioMode> = {
  playsInSilentMode: true,
  allowsRecording: false,
  shouldPlayInBackground: false,
  allowsBackgroundRecording: false,
};

export async function enterEditorAudioSession(): Promise<void> {
  try {
    await setAudioModeAsync(EDITOR_AUDIO_MODE);
  } catch {
    // Missing native audio is handled by the feature flags / fallbacks.
  }
}

export async function exitEditorAudioSession(): Promise<void> {
  try {
    await setAudioModeAsync(DEFAULT_AUDIO_MODE);
  } catch {
    // Restoring the default is best effort.
  }
}

/**
 * Copies bundled music and recorded voice-over into the draft folder (VC3.1).
 *
 * Preview and export always read the copy inside the draft, never the asset
 * bundle or the recorder cache. Files and asset resolution are injectable so
 * unit tests never touch the native filesystem.
 */

import { Asset } from "expo-asset";
import { File } from "expo-file-system";

import type { VideoDraftMusic, VideoDraftVoice } from "../types";
import {
  DEFAULT_VOICE_VOLUME,
  MIN_VOICE_DURATION_MS,
} from "./audio-config";
import { asVideoComposerError, VideoComposerError } from "./errors";
import {
  clampVolume,
  defaultMusicVolume,
  getMusicTrack,
} from "./music-catalog";

export type AudioFilesDependencies = {
  resolveAssetUri(module: number): Promise<string>;
  copyFile(fromUri: string, toUri: string): Promise<void>;
  moveFile(fromUri: string, toUri: string): Promise<void>;
  deleteFile(uri: string): Promise<void>;
};

export const expoAudioFiles: AudioFilesDependencies = {
  async resolveAssetUri(module) {
    const asset = Asset.fromModule(module);
    await asset.downloadAsync();
    return asset.localUri ?? asset.uri;
  },

  async copyFile(fromUri, toUri) {
    await new File(fromUri).copy(new File(toUri), { overwrite: true });
  },

  async moveFile(fromUri, toUri) {
    await new File(fromUri).move(new File(toUri), { overwrite: true });
  },

  async deleteFile(uri) {
    const file = new File(uri);
    if (file.exists) file.delete();
  },
};

function tempUriFor(destinationUri: string): string {
  return `${destinationUri}.tmp`;
}

async function replaceDraftFile(
  deps: AudioFilesDependencies,
  sourceUri: string,
  destinationUri: string,
): Promise<void> {
  const tempUri = tempUriFor(destinationUri);
  try {
    await deps.copyFile(sourceUri, tempUri);
    await deps.moveFile(tempUri, destinationUri);
  } catch (failure) {
    try {
      await deps.deleteFile(tempUri);
    } catch {
      // Best effort; the previous draft file is still intact.
    }
    throw failure;
  }
}

export type ImportMusicOptions = {
  hasVoice?: boolean;
  volume?: number;
  deps?: AudioFilesDependencies;
};

/** Resolves a catalog module, copies it to the draft, and returns the draft track. */
export async function importMusicTrack(
  trackId: string,
  destinationUri: string,
  options: ImportMusicOptions = {},
): Promise<VideoDraftMusic> {
  const track = getMusicTrack(trackId);
  if (!track) throw new VideoComposerError("MUSIC_COPY_FAILED");

  const deps = options.deps ?? expoAudioFiles;
  try {
    const sourceUri = await deps.resolveAssetUri(track.module);
    if (!sourceUri) throw new VideoComposerError("MUSIC_COPY_FAILED");
    await replaceDraftFile(deps, sourceUri, destinationUri);
  } catch (failure) {
    throw asVideoComposerError(failure, "MUSIC_COPY_FAILED");
  }

  return {
    trackId: track.id,
    name: track.title,
    path: destinationUri,
    durationMs: track.durationMs,
    volume: clampVolume(
      options.volume ?? defaultMusicVolume(options.hasVoice ?? false),
    ),
  };
}

/** Copies a recorder output into the draft and returns the draft voice track. */
export async function copyVoiceRecording(
  sourceUri: string,
  destinationUri: string,
  durationMs: number,
  volume: number = DEFAULT_VOICE_VOLUME,
  deps: AudioFilesDependencies = expoAudioFiles,
): Promise<VideoDraftVoice> {
  if (!(durationMs >= MIN_VOICE_DURATION_MS)) {
    throw new VideoComposerError("VOICE_TOO_SHORT");
  }

  try {
    await replaceDraftFile(deps, sourceUri, destinationUri);
  } catch (failure) {
    throw asVideoComposerError(failure, "VOICE_RECORD_FAILED");
  }

  return {
    path: destinationUri,
    durationMs: Math.round(durationMs),
    volume: clampVolume(volume),
  };
}

/** Best-effort removal of a draft audio file (remove/re-record). */
export async function removeAudioFile(
  uri: string,
  deps: AudioFilesDependencies = expoAudioFiles,
): Promise<void> {
  try {
    await deps.deleteFile(uri);
  } catch {
    // Cleanup at app start also removes unreferenced files.
  }
}

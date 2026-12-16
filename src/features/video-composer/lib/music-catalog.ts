/**
 * Bundled music catalog (VC3.1, spec §8.2).
 *
 * Ten short dev-only tracks ship inside the binary. Selecting one copies the
 * resolved asset into the draft (`music.m4a`) so preview and export never read
 * the bundle again — a catalog change cannot break an old draft.
 *
 * Assets are synthesized placeholders; see `assets/music/LICENSE`. Replace
 * them with clearly licensed music before production.
 */

import type { ThemeColorName } from "@/shared/ui";

import {
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_MUSIC_VOLUME_WITH_VOICE,
} from "./audio-config";

export type MusicTrack = {
  id: string;
  title: string;
  artist: string;
  durationMs: number;
  module: number;
  /** Semantic token used for the placeholder artwork block. */
  color: ThemeColorName;
};

export const MUSIC_CATALOG: readonly MusicTrack[] = [
  {
    id: "dev-01",
    title: "Morning Light",
    artist: "Titan Studio",
    durationMs: 20_000,
    module: require("../../../../assets/music/dev-01.m4a"),
    color: "primary",
  },
  {
    id: "dev-02",
    title: "Night Drive",
    artist: "Titan Studio",
    durationMs: 24_000,
    module: require("../../../../assets/music/dev-02.m4a"),
    color: "brand",
  },
  {
    id: "dev-03",
    title: "Soft Steps",
    artist: "Titan Studio",
    durationMs: 18_000,
    module: require("../../../../assets/music/dev-03.m4a"),
    color: "success",
  },
  {
    id: "dev-04",
    title: "Open Sky",
    artist: "Titan Studio",
    durationMs: 30_000,
    module: require("../../../../assets/music/dev-04.m4a"),
    color: "primaryPressed",
  },
  {
    id: "dev-05",
    title: "Quiet Room",
    artist: "Titan Studio",
    durationMs: 16_000,
    module: require("../../../../assets/music/dev-05.m4a"),
    color: "focusRing",
  },
  {
    id: "dev-06",
    title: "City Bloom",
    artist: "Titan Studio",
    durationMs: 22_000,
    module: require("../../../../assets/music/dev-06.m4a"),
    color: "warning",
  },
  {
    id: "dev-07",
    title: "Golden Hour",
    artist: "Titan Studio",
    durationMs: 26_000,
    module: require("../../../../assets/music/dev-07.m4a"),
    color: "danger",
  },
  {
    id: "dev-08",
    title: "Drift",
    artist: "Titan Studio",
    durationMs: 28_000,
    module: require("../../../../assets/music/dev-08.m4a"),
    color: "textSecondary",
  },
  {
    id: "dev-09",
    title: "Paper Planes",
    artist: "Titan Studio",
    durationMs: 17_000,
    module: require("../../../../assets/music/dev-09.m4a"),
    color: "textPrimary",
  },
  {
    id: "dev-10",
    title: "Blue Hour",
    artist: "Titan Studio",
    durationMs: 21_000,
    module: require("../../../../assets/music/dev-10.m4a"),
    color: "textTertiary",
  },
];

const trackById = new Map<string, MusicTrack>(
  MUSIC_CATALOG.map((track) => [track.id, track]),
);

export function getMusicTrack(trackId: string): MusicTrack | undefined {
  return trackById.get(trackId);
}

/** Default volume for a newly selected track (§8.1). */
export function defaultMusicVolume(hasVoice: boolean): number {
  return hasVoice ? DEFAULT_MUSIC_VOLUME_WITH_VOICE : DEFAULT_MUSIC_VOLUME;
}

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

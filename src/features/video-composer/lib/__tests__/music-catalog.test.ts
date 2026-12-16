/**
 * VC3.1 music catalog metadata and volume defaults.
 */

import {
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_MUSIC_VOLUME_WITH_VOICE,
} from "../audio-config";
import {
  MUSIC_CATALOG,
  clampVolume,
  defaultMusicVolume,
  getMusicTrack,
} from "../music-catalog";

describe("MUSIC_CATALOG", () => {
  it("ships ten tracks with unique ids and positive durations", () => {
    expect(MUSIC_CATALOG).toHaveLength(10);
    expect(new Set(MUSIC_CATALOG.map((track) => track.id)).size).toBe(10);

    for (const track of MUSIC_CATALOG) {
      expect(track.durationMs).toBeGreaterThan(0);
      expect(track.title.length).toBeGreaterThan(0);
      expect(track.artist.length).toBeGreaterThan(0);
      expect(typeof track.module).toBe("number");
      expect(track.color.length).toBeGreaterThan(0);
    }
  });

  it("keeps every track inside the 15–30 second budget", () => {
    for (const track of MUSIC_CATALOG) {
      expect(track.durationMs).toBeGreaterThanOrEqual(15_000);
      expect(track.durationMs).toBeLessThanOrEqual(30_000);
    }
  });

  it("looks tracks up by id", () => {
    expect(getMusicTrack("dev-01")?.title).toBe("Morning Light");
    expect(getMusicTrack("missing")).toBeUndefined();
  });
});

describe("volume defaults", () => {
  it("uses 0.8, or 0.5 with a voice-over", () => {
    expect(defaultMusicVolume(false)).toBe(DEFAULT_MUSIC_VOLUME);
    expect(defaultMusicVolume(true)).toBe(DEFAULT_MUSIC_VOLUME_WITH_VOICE);
  });

  it("clamps out-of-range volumes", () => {
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(0.4)).toBe(0.4);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(Number.NaN)).toBe(0);
  });
});

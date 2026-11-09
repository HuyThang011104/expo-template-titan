/**
 * Audio constants and the local multi-track kill switch (spec §8).
 *
 * `VIDEO_MULTITRACK_AUDIO` is flipped by VC3.3 after the device audio gate.
 * It is a local constant, not a remote feature flag: hiding music/voice after
 * a failed gate must be deterministic in the shipped JS bundle.
 */

/** Multi-track audio passed the acceptance gate; flip to `false` to keep original only. */
export const VIDEO_MULTITRACK_AUDIO = true;

export const DEFAULT_ORIGINAL_VOLUME = 1;
export const DEFAULT_MUSIC_VOLUME = 0.8;
export const DEFAULT_MUSIC_VOLUME_WITH_VOICE = 0.5;
export const DEFAULT_VOICE_VOLUME = 1;

/** Warn (never normalize) when the summed volumes clip this threshold. */
export const MAX_TOTAL_VOLUME_WARNING = 1.5;

/** Music may repeat at most eight times to fill the composition (§8.1). */
export const MUSIC_MAX_LOOPS = 8;

/** Voice-over shorter than this is treated as an accidental tap. */
export const MIN_VOICE_DURATION_MS = 500;

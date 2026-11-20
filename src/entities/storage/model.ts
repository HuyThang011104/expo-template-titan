/**
 * Storage model (S6).
 *
 * Plain types, standalone (no entity-to-entity imports).
 * Playback prefs mirror the backend contract subset for storage
 * (`autoplay`, `hdUpload`, `dataSaver`); usage is cache + media bytes.
 */

export type AutoplayMode = "never" | "wifi" | "always";

export type StoragePlaybackPrefs = {
  autoplay: AutoplayMode;
  hdUpload: boolean;
  dataSaver: boolean;
};

export type StorageUsage = {
  cacheBytes: number;
  mediaBytes: number;
};

const UNITS = ["B", "KB", "MB", "GB"] as const;

/** Format bytes as `128.4 MB`; never throws, falls back to `—`. */
export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = unit === 0 ? Math.round(value).toString() : value.toFixed(1);
  return `${rounded} ${UNITS[unit]}`;
}

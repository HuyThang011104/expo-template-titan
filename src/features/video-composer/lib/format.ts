/**
 * Locale-aware duration formatting (VC5.1, spec §15.2).
 *
 * Durations are always shown as `mm:ss`; the digits come from the active
 * locale so en/vi/es render the same shape with locale-formatted numerals.
 */

import { getDeviceLocale } from "@/shared/i18n";

function pad(value: number, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, {
      minimumIntegerDigits: 2,
      useGrouping: false,
    }).format(value);
  } catch {
    return value < 10 ? `0${value}` : `${value}`;
  }
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const locale = getDeviceLocale();
  return `${pad(minutes, locale)}:${pad(seconds, locale)}`;
}

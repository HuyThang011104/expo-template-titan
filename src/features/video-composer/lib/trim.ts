/**
 * Pure trim math (§4.4). All UI drags go through these helpers so the
 * 100 ms step, 1 s minimum, 60 s maximum, and source bounds stay consistent.
 */

import type { VideoDraftTrim } from "../types";
import { VIDEO_LIMITS } from "./limits";

export const TRIM_STEP_MS = 100;

const MIN_TRIM_MS = VIDEO_LIMITS.minTrimDurationMs;
const MAX_TRIM_MS = VIDEO_LIMITS.maxTrimDurationMs;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function snapToStep(ms: number): number {
  return Math.round(ms / TRIM_STEP_MS) * TRIM_STEP_MS;
}

export function trimDurationMs(trim: VideoDraftTrim): number {
  return Math.max(0, trim.endMs - trim.startMs);
}

export function normalizeTrimWindow(
  trim: VideoDraftTrim,
  sourceDurationMs: number,
): VideoDraftTrim {
  const total = Math.max(0, sourceDurationMs);
  if (total <= 0) return { startMs: 0, endMs: 0 };

  const minDuration = Math.min(MIN_TRIM_MS, total);
  const maxDuration = Math.min(MAX_TRIM_MS, total);
  const start = snapToStep(
    clamp(trim.startMs, 0, Math.max(0, total - minDuration)),
  );
  const minEnd = Math.min(total, start + minDuration);
  const maxEnd = Math.min(total, start + maxDuration);
  const end = snapToStep(clamp(trim.endMs, minEnd, maxEnd));

  if (end <= start) {
    const fallback = Math.min(total, start + Math.max(1, minDuration));
    return { startMs: start, endMs: fallback };
  }
  return { startMs: start, endMs: end };
}

export function setTrimStart(
  trim: VideoDraftTrim,
  nextStartMs: number,
  sourceDurationMs: number,
): VideoDraftTrim {
  const total = Math.max(0, sourceDurationMs);
  const maxDuration = Math.min(MAX_TRIM_MS, total);
  const minDuration = Math.min(MIN_TRIM_MS, total);
  const end = Math.min(trim.endMs, total);
  const start = snapToStep(
    clamp(
      nextStartMs,
      Math.max(0, end - maxDuration),
      Math.max(0, end - minDuration),
    ),
  );
  return normalizeTrimWindow({ startMs: start, endMs: end }, total);
}

export function setTrimEnd(
  trim: VideoDraftTrim,
  nextEndMs: number,
  sourceDurationMs: number,
): VideoDraftTrim {
  const total = Math.max(0, sourceDurationMs);
  const maxDuration = Math.min(MAX_TRIM_MS, total);
  const minDuration = Math.min(MIN_TRIM_MS, total);
  const start = clamp(trim.startMs, 0, total);
  const end = snapToStep(
    clamp(
      nextEndMs,
      Math.min(total, start + minDuration),
      Math.min(total, start + maxDuration),
    ),
  );
  return normalizeTrimWindow({ startMs: start, endMs: end }, total);
}

export function shiftTrimWindow(
  trim: VideoDraftTrim,
  deltaMs: number,
  sourceDurationMs: number,
): VideoDraftTrim {
  const total = Math.max(0, sourceDurationMs);
  const duration = Math.min(trimDurationMs(trim), Math.min(MAX_TRIM_MS, total));
  const maxStart = Math.max(0, total - duration);
  const start = snapToStep(clamp(trim.startMs + deltaMs, 0, maxStart));
  return { startMs: start, endMs: Math.min(total, start + duration) };
}

export function clampPlayhead(
  playheadMs: number,
  trim: VideoDraftTrim,
): number {
  return clamp(playheadMs, trim.startMs, trim.endMs);
}

export function isTrimValid(
  trim: VideoDraftTrim,
  sourceDurationMs: number,
): boolean {
  const duration = trimDurationMs(trim);
  return (
    sourceDurationMs >= MIN_TRIM_MS &&
    trim.startMs >= 0 &&
    trim.endMs <= sourceDurationMs &&
    trim.endMs > trim.startMs &&
    duration >= MIN_TRIM_MS &&
    duration <= MAX_TRIM_MS
  );
}

/** Sampled source times (ms) inside `[startMs, endMs)`, used for frames. */
export function thumbnailTimesForRange(
  startMs: number,
  endMs: number,
  count: number,
): number[] {
  const span = endMs - startMs;
  if (count <= 0 || span <= 0) return [];
  return Array.from(
    { length: count },
    (_, index) => startMs + (span * (index + 0.5)) / count,
  );
}

export function sourceThumbnailTimes(
  sourceDurationMs: number,
  count: number,
): number[] {
  return thumbnailTimesForRange(0, sourceDurationMs, count);
}

/** Cover time is stored relative to the composition (trim start = 0). */
export function coverTimeForSourceTime(
  sourceMs: number,
  trim: VideoDraftTrim,
): number {
  return clamp(sourceMs - trim.startMs, 0, trimDurationMs(trim));
}

export function sourceTimeForCoverTime(
  coverMs: number,
  trim: VideoDraftTrim,
): number {
  return clamp(trim.startMs + coverMs, trim.startMs, trim.endMs);
}

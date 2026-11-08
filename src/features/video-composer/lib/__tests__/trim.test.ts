/**
 * Pure trim math: 100 ms step, 1 s / 60 s clamps, source bounds, frame
 * sampling, and composition-relative cover times.
 */

import {
  clampPlayhead,
  coverTimeForSourceTime,
  isTrimValid,
  normalizeTrimWindow,
  setTrimEnd,
  setTrimStart,
  shiftTrimWindow,
  snapToStep,
  sourceThumbnailTimes,
  sourceTimeForCoverTime,
  thumbnailTimesForRange,
  trimDurationMs,
} from "../trim";

describe("trim math", () => {
  it("snaps to the 100 ms step", () => {
    expect(snapToStep(149)).toBe(100);
    expect(snapToStep(150)).toBe(200);
    expect(snapToStep(1_234)).toBe(1_200);
  });

  it("normalizes the window to the 1 s minimum and 60 s maximum", () => {
    expect(
      normalizeTrimWindow({ startMs: 0, endMs: 500 }, 30_000),
    ).toEqual({ startMs: 0, endMs: 1_000 });
    expect(
      normalizeTrimWindow({ startMs: 0, endMs: 120_000 }, 120_000),
    ).toEqual({ startMs: 0, endMs: 60_000 });
    expect(
      normalizeTrimWindow({ startMs: 0, endMs: 60_000 }, 30_000),
    ).toEqual({ startMs: 0, endMs: 30_000 });
  });

  it("keeps the trim handles inside the source and minimum duration", () => {
    const trim = { startMs: 20_000, endMs: 50_000 };

    expect(setTrimStart(trim, 49_500, 100_000)).toEqual({
      startMs: 49_000,
      endMs: 50_000,
    });
    expect(setTrimStart(trim, 10_000, 100_000)).toEqual({
      startMs: 10_000,
      endMs: 50_000,
    });
    expect(setTrimEnd(trim, 90_000, 100_000)).toEqual({
      startMs: 20_000,
      endMs: 80_000,
    });
  });

  it("shifts a 60 s window across a long source", () => {
    expect(
      shiftTrimWindow({ startMs: 10_000, endMs: 70_000 }, 50_000, 120_000),
    ).toEqual({ startMs: 60_000, endMs: 120_000 });
    expect(
      shiftTrimWindow({ startMs: 10_000, endMs: 70_000 }, -50_000, 120_000),
    ).toEqual({ startMs: 0, endMs: 60_000 });
  });

  it("validates duration and source bounds", () => {
    expect(isTrimValid({ startMs: 0, endMs: 1_000 }, 37_000)).toBe(true);
    expect(isTrimValid({ startMs: 0, endMs: 900 }, 37_000)).toBe(false);
    expect(isTrimValid({ startMs: 0, endMs: 61_000 }, 120_000)).toBe(false);
    expect(isTrimValid({ startMs: 0, endMs: 37_100 }, 37_000)).toBe(false);
  });

  it("samples frames inside the window", () => {
    const times = thumbnailTimesForRange(1_000, 2_000, 10);
    expect(times).toHaveLength(10);
    expect(times[0]).toBe(1_050);
    expect(times[9]).toBe(1_950);
    expect(sourceThumbnailTimes(1_000, 10)).toEqual(
      thumbnailTimesForRange(0, 1_000, 10),
    );
    expect(sourceThumbnailTimes(1_000, 10)[0]).toBe(50);
  });

  it("maps cover times relative to the composition", () => {
    const trim = { startMs: 1_000, endMs: 3_000 };
    expect(coverTimeForSourceTime(1_500, trim)).toBe(500);
    expect(coverTimeForSourceTime(500, trim)).toBe(0);
    expect(coverTimeForSourceTime(4_000, trim)).toBe(2_000);
    expect(sourceTimeForCoverTime(500, trim)).toBe(1_500);
    expect(trimDurationMs(trim)).toBe(2_000);
  });

  it("clamps the playhead to the window", () => {
    const trim = { startMs: 2_000, endMs: 5_000 };
    expect(clampPlayhead(1_000, trim)).toBe(2_000);
    expect(clampPlayhead(4_000, trim)).toBe(4_000);
    expect(clampPlayhead(9_000, trim)).toBe(5_000);
  });
});

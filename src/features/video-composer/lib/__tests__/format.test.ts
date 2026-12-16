/** VC5.1: locale-aware mm:ss formatting for trim/publish/audio/drafts. */

import { formatClock } from "../format";

describe("formatClock", () => {
  it("formats durations as zero-padded mm:ss", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(1_000)).toBe("00:01");
    expect(formatClock(37_400)).toBe("00:37");
    expect(formatClock(60_000)).toBe("01:00");
    expect(formatClock(125_000)).toBe("02:05");
  });

  it("clamps negative input", () => {
    expect(formatClock(-500)).toBe("00:00");
  });
});

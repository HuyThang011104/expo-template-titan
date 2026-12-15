import { pickReelsActiveIndex } from "../use-reels-active-index";

describe("pickReelsActiveIndex", () => {
  it("returns the pager position when in range", () => {
    expect(pickReelsActiveIndex(2, 5)).toBe(2);
    expect(pickReelsActiveIndex(0, 3)).toBe(0);
  });

  it("clamps out-of-range positions", () => {
    expect(pickReelsActiveIndex(-1, 3)).toBe(0);
    expect(pickReelsActiveIndex(9, 3)).toBe(2);
  });

  it("falls back to 0 for empty lists and unknown positions", () => {
    expect(pickReelsActiveIndex(0, 0)).toBe(0);
    expect(pickReelsActiveIndex(null, 4)).toBe(0);
    expect(pickReelsActiveIndex(undefined, 4)).toBe(0);
  });
});

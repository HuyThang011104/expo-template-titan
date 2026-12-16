import { createReelsGestureResolver, resolveDoubleTap } from "../reels-gesture";

describe("resolveDoubleTap", () => {
  it("maps edges to seek and center to like", () => {
    expect(resolveDoubleTap(10, 400)).toBe("double-seek-back");
    expect(resolveDoubleTap(200, 400)).toBe("double-like");
    expect(resolveDoubleTap(390, 400)).toBe("double-seek-forward");
  });
});

describe("reels gesture resolver", () => {
  it("resolves a single tap after the double-tap window", () => {
    const gestures = createReelsGestureResolver();
    expect(gestures.resolve({ type: "press", at: 0, x: 200, width: 400 }).kind).toBe("none");
    expect(gestures.resolve({ type: "release", at: 80 }).kind).toBe("none");
    expect(gestures.resolve({ type: "timeout", at: 400 }).kind).toBe("tap");
  });

  it("resolves a center double-tap as like (single call)", () => {
    const gestures = createReelsGestureResolver();
    gestures.resolve({ type: "press", at: 0, x: 200, width: 400 });
    gestures.resolve({ type: "release", at: 80 });
    gestures.resolve({ type: "press", at: 200, x: 205, width: 400 });
    expect(gestures.resolve({ type: "release", at: 280 }).kind).toBe("double-like");
  });

  it("resolves edge double-taps as seek", () => {
    const gestures = createReelsGestureResolver();
    gestures.resolve({ type: "press", at: 0, x: 10, width: 400 });
    gestures.resolve({ type: "release", at: 60 });
    gestures.resolve({ type: "press", at: 150, x: 12, width: 400 });
    expect(gestures.resolve({ type: "release", at: 210 }).kind).toBe("double-seek-back");
  });

  it("enters x2 on long-press hold and exits on release", () => {
    const gestures = createReelsGestureResolver();
    gestures.resolve({ type: "press", at: 0, x: 200, width: 400 });
    expect(gestures.resolve({ type: "timeout", at: 450 }).kind).toBe("x2-enter");
    expect(gestures.resolve({ type: "release", at: 900 }).kind).toBe("x2-exit");
  });

  it("does not emit tap while x2 is held", () => {
    const gestures = createReelsGestureResolver();
    gestures.resolve({ type: "press", at: 0, x: 200, width: 400 });
    gestures.resolve({ type: "timeout", at: 450 });
    expect(gestures.resolve({ type: "release", at: 1200 }).kind).toBe("x2-exit");
    expect(gestures.resolve({ type: "timeout", at: 1600 }).kind).toBe("none");
  });
});

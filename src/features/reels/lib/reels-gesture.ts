/**
 * Reels gesture resolver (R2).
 *
 * Pure state machine so tap / double-tap / long-press x2 resolve without a
 * native player. Priority: long-press > double-tap > tap.
 *
 * - Tap: single press, resolved after `DOUBLE_TAP_WINDOW_MS` with no second tap.
 * - Double-tap: two presses within the window. Center/right → like, edges → ∓5s.
 * - Long-press: hold ≥ `LONG_PRESS_MS` → x2 until release.
 */

export const DOUBLE_TAP_WINDOW_MS = 250;
export const LONG_PRESS_MS = 400;
export const SEEK_STEP_SECONDS = 5;
export const EDGE_ZONE_RATIO = 0.25;

export type ReelsGestureKind = "tap" | "double-like" | "double-seek-back" | "double-seek-forward" | "x2-enter";

export type ReelsTapPoint = { x: number; width: number };

/** Which double-tap action applies for a press at `x` in a `width` frame. */
export function resolveDoubleTap(x: number, width: number): ReelsGestureKind {
  if (width <= 0) return "double-like";
  const ratio = x / width;
  if (ratio < EDGE_ZONE_RATIO) return "double-seek-back";
  if (ratio > 1 - EDGE_ZONE_RATIO) return "double-seek-forward";
  return "double-like";
}

export type ReelsGestureEvent =
  | { type: "press"; at: number; x: number; width: number }
  | { type: "release"; at: number }
  | { type: "timeout"; at: number };

export type ReelsGestureOutput =
  | { kind: "tap" }
  | { kind: "double-like" }
  | { kind: "double-seek-back" }
  | { kind: "double-seek-forward" }
  | { kind: "x2-enter" }
  | { kind: "x2-exit" }
  | { kind: "none" };

type PendingTap = { at: number; x: number; width: number };

/**
 * Feed events in order; returns the gesture to dispatch (if any).
 * The caller owns timers: on `press` start a `LONG_PRESS_MS` timer that sends
 * `{ type: "timeout" }`, and on a first tap start a `DOUBLE_TAP_WINDOW_MS`
 * timer that also sends `{ type: "timeout" }` to flush a pending tap.
 */
export function createReelsGestureResolver() {
  let pending: PendingTap | null = null;
  let x2 = false;
  let pressAt: number | null = null;
  let pressPoint: ReelsTapPoint | null = null;

  function resolve(event: ReelsGestureEvent): ReelsGestureOutput {
    if (event.type === "press") {
      pressAt = event.at;
      pressPoint = { x: event.x, width: event.width };
      // Long-press wins: if this press is held, the timeout flips to x2.
      return { kind: "none" };
    }
    if (event.type === "timeout") {
      if (pressAt !== null && event.at - pressAt >= LONG_PRESS_MS) {
        x2 = true;
        return { kind: "x2-enter" };
      }
      if (pressAt === null && pending) {
        pending = null;
        return { kind: "tap" };
      }
      return { kind: "none" };
    }
    // release
    if (x2) {
      x2 = false;
      pressAt = null;
      pressPoint = null;
      pending = null;
      return { kind: "x2-exit" };
    }
    if (pressAt !== null && pressPoint && event.at - pressAt >= LONG_PRESS_MS) {
      // Held past the threshold but the timeout was missed: enter+exit at once.
      pressAt = null;
      pressPoint = null;
      pending = null;
      return { kind: "x2-exit" };
    }
    const point = pressPoint ?? { x: 0, width: 0 };
    pressAt = null;
    pressPoint = null;
    if (pending && event.at - pending.at <= DOUBLE_TAP_WINDOW_MS) {
      pending = null;
      return { kind: resolveDoubleTap(point.x, point.width) };
    }
    pending = { at: event.at, x: point.x, width: point.width };
    return { kind: "none" };
  }

  function reset(): void {
    pending = null;
    x2 = false;
    pressAt = null;
    pressPoint = null;
  }

  return { resolve, reset };
}

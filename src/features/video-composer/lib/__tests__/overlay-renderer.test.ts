/**
 * VC2.1 pure overlay geometry, ordering, limits, and draw order.
 * No Skia surface or native module is created.
 */

import type { VideoDraftOverlays, VideoTextOverlay } from "../../types";
import {
  checkOverlayLimits,
  clampOverlayScale,
  clampTextOpacity,
  drawOrder,
  drawOverlays,
  estimateTextBounds,
  hitTestBounds,
  hitTestOverlay,
  moveOverlayBy,
  nextOverlayZ,
  normalizedToPixels,
  patchOverlayTransform,
  removeOverlayById,
  stickerBounds,
  textSelectionBounds,
  textSelectionBoundsWithSize,
  topmostOverlayAt,
  topmostOverlayAtWithMetrics,
  type OverlayDrawResources,
} from "../overlay-renderer";

const WIDTH = 1000;
const HEIGHT = 1000;

function textLayer(overrides: Partial<VideoTextOverlay> = {}): VideoTextOverlay {
  return {
    id: "text-1",
    kind: "text",
    text: "Hello",
    font: "sans",
    "fontSize": 0.06,
    color: "#FFFFFF",
    align: "center",
    background: false,
    backgroundColor: "#000000",
    outline: false,
    outlineColor: "#000000",
    x: 0.5,
    y: 0.5,
    scale: 1,
    rotation: 0,
    opacity: 1,
    z: 1,
    ...overrides,
  };
}

function overlays(overrides: Partial<VideoDraftOverlays> = {}): VideoDraftOverlays {
  return { text: [], stickers: [], drawing: null, ...overrides };
}

describe("overlay geometry", () => {
  it("clamps scale to 0.2..4 and opacity to 0.3..1", () => {
    expect(clampOverlayScale(0.01)).toBe(0.2);
    expect(clampOverlayScale(9)).toBe(4);
    expect(clampOverlayScale(Number.NaN)).toBe(1);
    expect(clampTextOpacity(0)).toBe(0.3);
    expect(clampTextOpacity(2)).toBe(1);
  });

  it("maps normalized values to pixels", () => {
    expect(normalizedToPixels(0.25, 800)).toBe(200);
    expect(normalizedToPixels(2, 800)).toBe(800);
    expect(normalizedToPixels(-1, 800)).toBe(0);
  });

  it("hit-tests an unrotated box and its inverse rotation", () => {
    const bounds = {
      centerX: 500,
      centerY: 500,
      halfWidth: 100,
      halfHeight: 40,
      rotation: 0,
      scale: 1,
    };
    expect(hitTestBounds(599, 500, bounds)).toBe(true);
    expect(hitTestBounds(601, 500, bounds)).toBe(false);
    expect(hitTestBounds(500, 461, bounds)).toBe(true);

    const rotated = { ...bounds, rotation: 90 };
    expect(hitTestBounds(500, 599, rotated)).toBe(true);
    expect(hitTestBounds(560, 500, rotated)).toBe(false);
  });

  it("selects stickers and text with the same inverse transform", () => {
    const sticker = {
      id: "sticker-1",
      kind: "sticker" as const,
      stickerId: "shapes-heart",
      size: 0.2,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotation: 0,
      opacity: 1,
      z: 2,
    };
    expect(hitTestOverlay(500, 500, sticker, WIDTH, HEIGHT)).toBe(true);
    expect(hitTestOverlay(10, 10, sticker, WIDTH, HEIGHT)).toBe(false);

    const text = textLayer();
    const bounds = estimateTextBounds(text, WIDTH, HEIGHT);
    expect(hitTestBounds(bounds.centerX, bounds.centerY, bounds)).toBe(true);
  });

  it("finds the topmost layer by z", () => {
    const lower = textLayer({ id: "lower", z: 1, text: "A" });
    const upper = textLayer({ id: "upper", z: 5, text: "B" });
    const hit = topmostOverlayAt(
      overlays({ text: [upper, lower] }),
      500,
      500,
      WIDTH,
      HEIGHT,
    );
    expect(hit?.id).toBe("upper");
  });

  it("moves a layer by pixels while clamping to the canvas", () => {
    const layer = textLayer({ x: 0.5, y: 0.5 });
    expect(moveOverlayBy(layer, 100, -100, WIDTH, HEIGHT)).toEqual({
      x: 0.6,
      y: 0.4,
    });
    expect(moveOverlayBy(layer, 5000, 5000, WIDTH, HEIGHT)).toEqual({
      x: 1,
      y: 1,
    });
  });

  it("uses short-side fractions for sticker size", () => {
    const bounds = stickerBounds(
      {
        id: "s",
        kind: "sticker",
        stickerId: "shapes-heart",
        size: 0.5,
        x: 0.5,
        y: 0.5,
        scale: 2,
        rotation: 0,
        opacity: 1,
        z: 1,
      },
      2000,
      1000,
    );
    expect(bounds.halfWidth).toBe(250);
    expect(bounds.scale).toBe(2);
  });
});

describe("overlay ordering and edits", () => {
  it("draws drawing first, then stickers and text by z", () => {
    const order = drawOrder(
      overlays({
        drawing: { kind: "drawing", z: 99, color: "#000", width: 0.01, strokes: [] },
        stickers: [
          {
            id: "st",
            kind: "sticker",
            stickerId: "x",
            size: 0.2,
            x: 0.5,
            y: 0.5,
            scale: 1,
            rotation: 0,
            opacity: 1,
            z: 2,
          },
        ],
        text: [textLayer({ id: "t", z: 3 })],
      }),
    );
    expect(order.drawing).not.toBeNull();
    expect(order.stickers[0].id).toBe("st");
    expect(order.text[0].id).toBe("t");
    expect(nextOverlayZ(overlays({ text: [textLayer({ z: 7 })] }))).toBe(8);
  });

  it("patches only the target transform and removes layers", () => {
    const first = textLayer({ id: "a", z: 1 });
    const second = textLayer({ id: "b", z: 2 });
    const patched = patchOverlayTransform(
      overlays({ text: [first, second] }),
      "b",
      { x: 0.2, scale: 3 },
    );
    expect(patched.text[0]).toBe(first);
    expect(patched.text[1].x).toBe(0.2);
    expect(patched.text[1].scale).toBe(3);

    const removed = removeOverlayById(patched, "a");
    expect(removed.text.map((layer) => layer.id)).toEqual(["b"]);
  });

  it("blocks over-limit text, stickers, and drawing", () => {
    const tooManyText = overlays({
      text: Array.from({ length: 21 }, (_, index) =>
        textLayer({ id: `t${index}`, z: index }),
      ),
    });
    expect(checkOverlayLimits(tooManyText)).toBe("TEXT_LIMIT");

    expect(
      checkOverlayLimits(overlays({ text: [textLayer({ text: "x".repeat(201) })] })),
    ).toBe("TEXT_TOO_LONG");

    expect(
      checkOverlayLimits(
        overlays({
          drawing: {
            kind: "drawing",
            z: 0,
            color: "#000",
            width: 0.01,
            strokes: Array.from({ length: 101 }, () => ({ points: [] })),
          },
        }),
      ),
    ).toBe("DRAWING_STROKE_LIMIT");
  });
});

describe("drawOverlays", () => {
  function fakeCanvas() {
    const calls: string[] = [];
    return {
      calls,
      canvas: {
        save: () => calls.push("save"),
        restore: () => calls.push("restore"),
        translate: () => calls.push("translate"),
        rotate: () => calls.push("rotate"),
        scale: () => calls.push("scale"),
        drawImage: () => calls.push("image"),
        drawPath: () => calls.push("path"),
        drawRRect: () => calls.push("rrect"),
        saveLayer: () => calls.push("layer"),
      },
    };
  }

  function fakeResources(): OverlayDrawResources {
    const paint = { setAlphaf: jest.fn() };
    return {
      width: WIDTH,
      height: HEIGHT,
      shortSide: WIDTH,
      text: {
        "text-1": {
          id: "text-1",
          paragraph: { paint: () => undefined, getLongestLine: () => 10, getHeight: () => 10 },
          drawX: 0,
          drawY: 0,
          width: 10,
          height: 10,
          maxWidth: 900,
          background: null,
          backgroundPaint: null,
          outlineWidth: 0,
        },
      },
      stickers: {
        "sticker-1": {
          id: "sticker-1",
          image: {},
          width: 100,
          height: 100,
        },
      },
      drawing: {
        path: {},
        paint,
      },
      stickerPaint: paint,
      opacityPaint: paint,
    } as unknown as OverlayDrawResources;
  }

  it("P1: selection box uses real paragraph metrics, not the heuristic", () => {
    const layer = textLayer({ background: false, outline: false });
    const real = textSelectionBounds(
      layer,
      {
        id: "text-1",
        paragraph: {},
        drawX: 0,
        drawY: 0,
        width: 200,
        height: 60,
        maxWidth: 900,
        background: null,
        backgroundPaint: null,
        outlineWidth: 0,
      } as unknown as OverlayDrawResources["text"][string],
      WIDTH,
      HEIGHT,
    );
    expect(real.halfWidth).toBe(100);
    expect(real.halfHeight).toBe(30);

    const withChrome = textLayer({ background: true, outline: true });
    const padded = textSelectionBoundsWithSize(
      withChrome,
      { width: 200, height: 60, outlineWidth: 7 },
      WIDTH,
      HEIGHT,
    );
    // background pill (fontSize 0.06 * 1000 * 0.35 = 21) + outline (7)
    expect(padded.halfWidth).toBe(100 + 21 + 7);
    expect(padded.halfHeight).toBe(30 + 21 + 7);
  });

  it("P1: worklet-safe hit test prefers the real box over the heuristic", () => {
    const layer = textLayer({ id: "t", text: "Hi", x: 0.5, y: 0.5 });
    const tree = overlays({ text: [layer] });
    // Far outside the tiny "Hi" box but inside the wide heuristic box.
    const probeX = 500 + 150;
    expect(
      topmostOverlayAt(tree, probeX, 500, WIDTH, HEIGHT)?.id,
    ).not.toBeNull();
    expect(
      topmostOverlayAtWithMetrics(
        tree,
        { t: { width: 40, height: 30, outlineWidth: 0 } },
        probeX,
        500,
        WIDTH,
        HEIGHT,
      ),
    ).toBeNull();
  });

  it("draws strokes, then stickers, then text", () => {
    const { calls, canvas } = fakeCanvas();
    const sticker = {
      id: "sticker-1",
      kind: "sticker" as const,
      stickerId: "shapes-heart",
      size: 0.2,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotation: 0,
      opacity: 1,
      z: 2,
    };
    drawOverlays(
      canvas as never,
      overlays({
        drawing: { kind: "drawing", z: 0, color: "#000", width: 0.01, strokes: [] },
        stickers: [sticker],
        text: [textLayer({ z: 3 })],
      }),
      fakeResources(),
      WIDTH,
      HEIGHT,
    );

    expect(calls[0]).toBe("path");
    expect(calls).toContain("image");
    expect(calls.lastIndexOf("translate")).toBeGreaterThan(calls.indexOf("image"));
  });
});


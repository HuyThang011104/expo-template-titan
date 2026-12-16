/**
 * VC2.2 overlay editor: add/update, undo/redo, fit history, limits, and live
 * gesture commit. Skia is never imported here.
 */

import { act, renderHook } from "@testing-library/react-native";

import type { VideoDraftOverlays, VideoTextOverlay } from "../../types";
import {
  patchOverlayTransform,
} from "../../lib/overlay-renderer";
import { useOverlayEditor } from "../../hooks/use-overlay-editor";

function textLayer(id = "text-1", z = 1): VideoTextOverlay {
  return {
    id,
    kind: "text",
    text: "Hi",
    font: "sans",
    "fontSize": 0.06,
    color: "#fff",
    align: "center",
    background: false,
    backgroundColor: "#000",
    outline: false,
    outlineColor: "#000000",
    x: 0.5,
    y: 0.5,
    scale: 1,
    rotation: 0,
    opacity: 1,
    z,
  };
}

function baseOverlays(): VideoDraftOverlays {
  return { text: [textLayer()], stickers: [], drawing: null };
}

function input() {
  return {
    text: "Hello",
    font: "serif" as const,
    color: "#fff",
    align: "center" as const,
    background: true,
    backgroundColor: "#000",
  };
}

describe("useOverlayEditor", () => {
  it("adds a text layer and selects it", async () => {
    const onChange = jest.fn();
    const onFitChange = jest.fn();
    const overlays = baseOverlays();
    const { result } = await renderHook(() =>
      useOverlayEditor({
        overlays,
        fit: "cover",
        onChange,
        onFitChange,
      }),
    );

    await act(async () => {
      result.current.addText(input());
    });

    const next = onChange.mock.calls[0][0] as VideoDraftOverlays;
    expect(next.text).toHaveLength(2);
    expect(next.text[1].text).toBe("Hello");
    expect(result.current.selectedId).toBe(next.text[1].id);
  });

  it("updates, undoes, and redoes", async () => {
    const onChange = jest.fn();
    const onFitChange = jest.fn();
    const overlays = baseOverlays();
    const { result } = await renderHook(() =>
      useOverlayEditor({
        overlays,
        fit: "cover",
        onChange,
        onFitChange,
      }),
    );

    await act(async () => {
      result.current.updateText("text-1", { text: "Changed" });
    });
    expect(
      (onChange.mock.calls[0][0] as VideoDraftOverlays).text[0].text,
    ).toBe("Changed");
    expect(result.current.canUndo).toBe(true);

    await act(async () => {
      result.current.undo();
    });
    expect(
      (onChange.mock.calls[1][0] as VideoDraftOverlays).text[0].text,
    ).toBe("Hi");

    await act(async () => {
      result.current.redo();
    });
    expect(
      (onChange.mock.calls[2][0] as VideoDraftOverlays).text[0].text,
    ).toBe("Changed");
  });

  it("commits fit through history", async () => {
    const onChange = jest.fn();
    const onFitChange = jest.fn();
    const overlays = baseOverlays();
    const { result } = await renderHook(() =>
      useOverlayEditor({
        overlays,
        fit: "cover",
        onChange,
        onFitChange,
      }),
    );

    await act(async () => {
      result.current.toggleFit();
    });
    expect(onFitChange).toHaveBeenCalledWith("contain");

    await act(async () => {
      result.current.undo();
    });
    expect(onFitChange).toHaveBeenLastCalledWith("cover");
  });

  it("commits the live gesture state", async () => {
    const onChange = jest.fn();
    const onFitChange = jest.fn();
    const overlays = baseOverlays();
    const { result } = await renderHook(() =>
      useOverlayEditor({
        overlays,
        fit: "cover",
        onChange,
        onFitChange,
      }),
    );

    await act(async () => {
      result.current.liveOverlays.value = patchOverlayTransform(
        overlays,
        "text-1",
        { x: 0.25, y: 0.75 },
      );
      result.current.commitLive();
    });

    const next = onChange.mock.calls[0][0] as VideoDraftOverlays;
    expect(next.text[0].x).toBe(0.25);
    expect(next.text[0].y).toBe(0.75);
  });

  it("P1: defaults outline off and patches outline without moving the layer", async () => {
    const onChange = jest.fn();
    const onFitChange = jest.fn();
    const { result } = await renderHook(() =>
      useOverlayEditor({
        overlays: baseOverlays(),
        fit: "cover",
        onChange,
        onFitChange,
      }),
    );

    const box: { current: VideoTextOverlay | null } = { current: null };
    await act(async () => {
      box.current = result.current.addText({
        ...input(),
        outline: true,
        outlineColor: "#000000",
      });
    });
    expect(box.current?.outline).toBe(true);
    expect(box.current?.outlineColor).toBe("#000000");

    await act(async () => {
      result.current.updateText("text-1", {
        outline: true,
        outlineColor: "#000000",
      });
    });
    const next = onChange.mock.calls.at(-1)[0] as VideoDraftOverlays;
    expect(next.text[0].outline).toBe(true);
    expect(next.text[0].x).toBe(0.5);
    expect(next.text[0].y).toBe(0.5);
  });

  it("blocks adding text beyond the limit", async () => {
    const onChange = jest.fn();
    const onFitChange = jest.fn();
    const full: VideoDraftOverlays = {
      text: Array.from({ length: 20 }, (_, index) =>
        textLayer(`t${index}`, index + 1),
      ),
      stickers: [],
      drawing: null,
    };
    const { result } = await renderHook(() =>
      useOverlayEditor({
        overlays: full,
        fit: "cover",
        onChange,
        onFitChange,
      }),
    );

    let added: unknown = "not-called";
    await act(async () => {
      added = result.current.addText(input());
    });

    expect(added).toBeNull();
    expect(result.current.error).toBe("TEXT_LIMIT");
    expect(onChange).not.toHaveBeenCalled();
  });
});




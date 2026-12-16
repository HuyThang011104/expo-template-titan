/**
 * Overlay editor state (VC2.2, spec §4.5/§6).
 *
 * Committed overlays live in the draft (React state). Live transforms during a
 * gesture live in a SharedValue so the preview redraws at vsync; the gesture
 * commits back into the draft when it ends. Undo/redo keeps 50 snapshots and
 * covers overlays + fit. Captions are explicitly out of scope.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSharedValue, type SharedValue } from "react-native-reanimated";

import type {
  VideoDraftOverlays,
  VideoDrawing,
  VideoFit,
  VideoStickerOverlay,
  VideoTextAlign,
  VideoTextFont,
  VideoTextOverlay,
} from "../types";
import { VIDEO_LIMITS } from "../lib/limits";
import {
  checkOverlayLimits,
  nextOverlayZ,
  removeOverlayById,
  type OverlayLimitCode,
} from "../lib/overlay-renderer";
import { createDraftId } from "../lib/paths";

export type NewTextOverlayInput = {
  text: string;
  font: VideoTextFont;
  color: string;
  align: VideoTextAlign;
  background: boolean;
  backgroundColor: string;
  outline?: boolean;
  outlineColor?: string;
  fontSize?: number;
  opacity?: number;
};

export type OverlayEditorError = OverlayLimitCode | null;

export type UseOverlayEditorOptions = {
  overlays: VideoDraftOverlays;
  fit: VideoFit;
  onChange: (overlays: VideoDraftOverlays) => void;
  onFitChange: (fit: VideoFit) => void;
};

export type UseOverlayEditorResult = {
  liveOverlays: SharedValue<VideoDraftOverlays>;
  selectedId: string | null;
  selectedOverlay: VideoTextOverlay | VideoStickerOverlay | null;
  error: OverlayEditorError;
  clearError: () => void;
  select: (id: string | null) => void;
  addText: (input: NewTextOverlayInput) => VideoTextOverlay | null;
  updateText: (
    id: string,
    patch: Partial<
      Pick<
        VideoTextOverlay,
        | "text"
        | "font"
        | "fontSize"
        | "color"
        | "align"
        | "background"
        | "backgroundColor"
        | "outline"
        | "outlineColor"
        | "opacity"
      >
    >,
  ) => boolean;
  addSticker: (stickerId: string) => VideoStickerOverlay | null;
  setDrawing: (drawing: VideoDrawing | null) => boolean;
  removeLayer: (id: string) => void;
  removeSelected: () => void;
  commitLive: () => void;
  setFit: (next: VideoFit) => void;
  toggleFit: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};

type EditorSnapshot = {
  overlays: VideoDraftOverlays;
  fit: VideoFit;
};

const MAX_TEXT_LAYER_SIZE = 0.14;

export function createTextOverlay(
  input: NewTextOverlayInput,
  z: number,
): VideoTextOverlay {
  return {
    id: createDraftId(),
    kind: "text",
    text: input.text.slice(0, VIDEO_LIMITS.maxTextLength),
    font: input.font,
    ["fontSize"]: Math.min(MAX_TEXT_LAYER_SIZE, input.fontSize ?? 0.06),
    color: input.color,
    align: input.align,
    background: input.background,
    backgroundColor: input.backgroundColor,
    outline: input.outline ?? false,
    outlineColor: input.outlineColor ?? "#000000",
    x: 0.5,
    y: 0.5,
    scale: 1,
    rotation: 0,
    opacity: input.opacity ?? 1,
    z,
  };
}

export function createStickerOverlay(
  stickerId: string,
  z: number,
): VideoStickerOverlay {
  return {
    id: createDraftId(),
    kind: "sticker",
    stickerId,
    size: 0.28,
    x: 0.5,
    y: 0.5,
    scale: 1,
    rotation: 0,
    opacity: 1,
    z,
  };
}

export function useOverlayEditor({
  overlays,
  fit,
  onChange,
  onFitChange,
}: UseOverlayEditorOptions): UseOverlayEditorResult {
  const liveOverlays = useSharedValue<VideoDraftOverlays>(overlays);
  const liveRef = useRef<SharedValue<VideoDraftOverlays>>(liveOverlays);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<OverlayEditorError>(null);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });

  const currentRef = useRef<EditorSnapshot>({ overlays, fit });
  const undoStack = useRef<EditorSnapshot[]>([]);
  const redoStack = useRef<EditorSnapshot[]>([]);

  // Parent draft is the source of truth after a commit/undo/redo. During a
  // gesture `overlays` does not change, so this effect does not clobber the
  // live SharedValue.
  useEffect(() => {
    liveRef.current = liveOverlays;
  }, [liveOverlays]);

  useEffect(() => {
    currentRef.current = { overlays, fit };
    liveRef.current.value = overlays;
  }, [fit, overlays]);

  const syncHistory = useCallback(() => {
    setHistoryCounts({
      undo: undoStack.current.length,
      redo: redoStack.current.length,
    });
  }, []);

  const pushHistory = useCallback(() => {
    undoStack.current.push(currentRef.current);
    if (undoStack.current.length > VIDEO_LIMITS.undoDepth) {
      undoStack.current.shift();
    }
    redoStack.current = [];
    syncHistory();
  }, [syncHistory]);

  const applySnapshot = useCallback(
    (snapshot: EditorSnapshot) => {
      const previousFit = currentRef.current.fit;
      currentRef.current = snapshot;
      liveRef.current.value = snapshot.overlays;
      onChange(snapshot.overlays);
      if (snapshot.fit !== previousFit) onFitChange(snapshot.fit);
    },
    [onChange, onFitChange],
  );

  const commit = useCallback(
    (
      nextOverlays: VideoDraftOverlays,
      nextFit: VideoFit,
      { record = true }: { record?: boolean } = {},
    ): boolean => {
      const limit = checkOverlayLimits(nextOverlays);
      if (limit) {
        setError(limit);
        return false;
      }
      setError(null);
      if (record) pushHistory();
      applySnapshot({ overlays: nextOverlays, fit: nextFit });
      return true;
    },
    [applySnapshot, pushHistory],
  );

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
  }, []);

  const addText = useCallback(
    (input: NewTextOverlayInput): VideoTextOverlay | null => {
      const current = currentRef.current.overlays;
      if (current.text.length >= VIDEO_LIMITS.maxTextLayers) {
        setError("TEXT_LIMIT");
        return null;
      }
      const layer = createTextOverlay(input, nextOverlayZ(current));
      const next: VideoDraftOverlays = {
        ...current,
        text: [...current.text, layer],
      };
      if (!commit(next, currentRef.current.fit)) return null;
      setSelectedId(layer.id);
      return layer;
    },
    [commit],
  );

  const updateText = useCallback<UseOverlayEditorResult["updateText"]>(
    (id, patch) => {
      const current = currentRef.current.overlays;
      const next: VideoDraftOverlays = {
        ...current,
        text: current.text.map((layer) =>
          layer.id === id
            ? {
                ...layer,
                ...patch,
                text:
                  patch.text === undefined
                    ? layer.text
                    : patch.text.slice(0, VIDEO_LIMITS.maxTextLength),
              }
            : layer,
        ),
      };
      return commit(next, currentRef.current.fit);
    },
    [commit],
  );

  const addSticker = useCallback(
    (stickerId: string): VideoStickerOverlay | null => {
      const current = currentRef.current.overlays;
      if (current.stickers.length >= VIDEO_LIMITS.maxStickerLayers) {
        setError("STICKER_LIMIT");
        return null;
      }
      const layer = createStickerOverlay(stickerId, nextOverlayZ(current));
      const next: VideoDraftOverlays = {
        ...current,
        stickers: [...current.stickers, layer],
      };
      if (!commit(next, currentRef.current.fit)) return null;
      setSelectedId(layer.id);
      return layer;
    },
    [commit],
  );

  const setDrawing = useCallback(
    (drawing: VideoDrawing | null): boolean => {
      const current = currentRef.current.overlays;
      const next: VideoDraftOverlays = { ...current, drawing };
      return commit(next, currentRef.current.fit);
    },
    [commit],
  );

  const removeLayer = useCallback(
    (id: string) => {
      const current = currentRef.current.overlays;
      const next = removeOverlayById(current, id);
      if (commit(next, currentRef.current.fit)) {
        setSelectedId((selected) => (selected === id ? null : selected));
      }
    },
    [commit],
  );

  const removeSelected = useCallback(() => {
    if (selectedId) removeLayer(selectedId);
  }, [removeLayer, selectedId]);

  const commitLive = useCallback(() => {
    const live = liveRef.current.value;
    if (live === currentRef.current.overlays) return;
    commit(live, currentRef.current.fit);
  }, [commit]);

  const setFit = useCallback(
    (nextFit: VideoFit) => {
      if (nextFit === currentRef.current.fit) return;
      commit(currentRef.current.overlays, nextFit);
    },
    [commit],
  );

  const toggleFit = useCallback(() => {
    setFit(currentRef.current.fit === "cover" ? "contain" : "cover");
  }, [setFit]);

  const undo = useCallback(() => {
    const previous = undoStack.current.pop();
    if (!previous) return;
    redoStack.current.push(currentRef.current);
    applySnapshot(previous);
    syncHistory();
  }, [applySnapshot, syncHistory]);

  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(currentRef.current);
    applySnapshot(next);
    syncHistory();
  }, [applySnapshot, syncHistory]);

  const selectedOverlay = useMemo(() => {
    if (!selectedId) return null;
    return (
      overlays.text.find((layer) => layer.id === selectedId) ??
      overlays.stickers.find((layer) => layer.id === selectedId) ??
      null
    );
  }, [overlays.stickers, overlays.text, selectedId]);

  const canUndo = historyCounts.undo > 0;
  const canRedo = historyCounts.redo > 0;

  return {
    liveOverlays,
    selectedId,
    selectedOverlay,
    error,
    clearError: useCallback(() => setError(null), []),
    select,
    addText,
    updateText,
    addSticker,
    setDrawing,
    removeLayer,
    removeSelected,
    commitLive,
    setFit,
    toggleFit,
    undo,
    redo,
    canUndo,
    canRedo,
  };
}







/**
 * P1 TikTok-lite: outline defaults keep pre-P1 drafts readable.
 */

import { createVideoDraft, validateVideoDraft } from "../draft-schema";
import type { VideoDraftSource } from "../../types";

function source(): VideoDraftSource {
  return {
    path: "file:///clip.mp4",
    mimeType: "video/mp4",
    width: 1080,
    height: 1920,
    durationMs: 10_000,
    fileSize: 1_000_000,
    rotationDegrees: 0,
    codec: "h264",
    bitDepth: 8,
    isHdr: false,
    hasAudio: true,
  };
}

describe("draft-schema P1 outline", () => {
  it("parses a pre-P1 text layer without outline fields", () => {
    const draft = createVideoDraft({
      userId: "user-1",
      source: source(),
      trim: { startMs: 0, endMs: 10_000 },
    });
    const legacy = {
      ...draft,
      overlays: {
        ...draft.overlays,
        text: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            kind: "text",
            text: "Hi",
            font: "sans",
            fontSize: 0.06,
            color: "#FFFFFF",
            align: "center",
            background: false,
            backgroundColor: "#000000",
            x: 0.5,
            y: 0.5,
            scale: 1,
            rotation: 0,
            opacity: 1,
            z: 1,
          },
        ],
      },
    };
    const parsed = validateVideoDraft(legacy);
    expect(parsed.overlays.text[0].outline).toBe(false);
    expect(parsed.overlays.text[0].outlineColor).toBe("#000000");
  });

  it("defaults a pre-mirror source to unmirrored", () => {
    const draft = createVideoDraft({
      userId: "user-1",
      source: source(),
      trim: { startMs: 0, endMs: 10_000 },
    });
    const { mirror, ...legacySource } = draft.source;
    expect(mirror).toBe(false);
    const parsed = validateVideoDraft({ ...draft, source: legacySource });
    expect(parsed.source.mirror).toBe(false);
  });

  it("keeps explicit outline values", () => {
    const draft = createVideoDraft({
      userId: "user-1",
      source: source(),
      trim: { startMs: 0, endMs: 10_000 },
    });
    const withOutline = {
      ...draft,
      overlays: {
        ...draft.overlays,
        text: [
          {
            ...draft.overlays.text,
            id: "11111111-1111-4111-8111-111111111111",
            kind: "text",
            text: "Hi",
            font: "sans",
            fontSize: 0.06,
            color: "#FFFFFF",
            align: "center",
            background: false,
            backgroundColor: "#000000",
            outline: true,
            outlineColor: "#000000",
            x: 0.5,
            y: 0.5,
            scale: 1,
            rotation: 0,
            opacity: 1,
            z: 1,
          },
        ],
      },
    };
    const parsed = validateVideoDraft(withOutline);
    expect(parsed.overlays.text[0].outline).toBe(true);
  });
});

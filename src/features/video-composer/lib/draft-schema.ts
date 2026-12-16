/**
 * Draft JSON schema (`schemaVersion: 1`) and serialization helpers.
 *
 * Future versions are rejected with `DRAFT_VERSION_UNSUPPORTED` and are never
 * deleted by this module. Unknown fields are stripped, not persisted blindly.
 */

import { z } from "zod";

import type {
  VideoDraft,
  VideoDraftIndexEntry,
  VideoDraftSource,
  VideoDraftTrim,
} from "../types";
import { VideoComposerError } from "./errors";
import { VIDEO_LIMITS } from "./limits";
import { createDraftId, isDraftId } from "./paths";

export const VIDEO_DRAFT_SCHEMA_VERSION = 1;

const uuidSchema = z
  .string()
  .refine(isDraftId, { message: "Must be a UUID" });

const isoDateSchema = z.string().datetime({ offset: true });

const overlayBaseShape = {
  id: z.string().min(1),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  scale: z.number().min(0.2).max(4),
  rotation: z.number(),
  opacity: z.number().min(0).max(1),
  z: z.number().int().nonnegative(),
};

const textOverlaySchema = z.object({
  ...overlayBaseShape,
  kind: z.literal("text"),
  text: z.string().max(VIDEO_LIMITS.maxTextLength),
  font: z.enum(["sans", "serif", "mono"]),
  // Quoted model key: it is persisted JSON, not a UI token.
  "fontSize": z.number().positive(),
  color: z.string().min(1),
  align: z.enum(["left", "center", "right"]),
  background: z.boolean(),
  backgroundColor: z.string().min(1),
  // P1 outline: defaults keep drafts written before P1 readable.
  outline: z.boolean().default(false),
  outlineColor: z.string().min(1).default("#000000"),
});

const stickerOverlaySchema = z.object({
  ...overlayBaseShape,
  kind: z.literal("sticker"),
  stickerId: z.string().min(1),
  size: z.number().positive(),
});

const pointSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

const drawingSchema = z
  .object({
    kind: z.literal("drawing"),
    z: z.number().int().nonnegative(),
    color: z.string().min(1),
    width: z.number().positive(),
    strokes: z
      .array(z.object({ points: z.array(pointSchema).max(VIDEO_LIMITS.maxPointsPerStroke) }))
      .max(VIDEO_LIMITS.maxDrawingStrokes),
  })
  .refine(
    (drawing) =>
      drawing.strokes.reduce((total, stroke) => total + stroke.points.length, 0) <=
      VIDEO_LIMITS.maxTotalPoints,
    { message: "Too many drawing points" },
  );

const sourceSchema = z.object({
  path: z.string().min(1),
  mimeType: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  durationMs: z.number().nonnegative(),
  fileSize: z.number().nonnegative(),
  rotationDegrees: z.union([
    z.literal(0),
    z.literal(90),
    z.literal(180),
    z.literal(270),
  ]),
  codec: z.string().nullable(),
  bitDepth: z.union([z.literal(8), z.literal(10)]).nullable(),
  isHdr: z.boolean().nullable(),
  hasAudio: z.boolean(),
  // Drafts written before the front-camera mirror fix omit this; default
  // keeps them readable and preserves the old (unmirrored) export.
  mirror: z.boolean().default(false),
});

const trimSchema = z
  .object({
    startMs: z.number().nonnegative(),
    endMs: z.number().nonnegative(),
  })
  .refine((trim) => trim.endMs > trim.startMs, {
    message: "Trim end must be after start",
  })
  .refine(
    (trim) =>
      trim.endMs - trim.startMs >= VIDEO_LIMITS.minTrimDurationMs &&
      trim.endMs - trim.startMs <= VIDEO_LIMITS.maxTrimDurationMs,
    { message: "Trim duration is out of range" },
  );

const musicSchema = z.object({
  trackId: z.string().min(1),
  name: z.string().min(1),
  path: z.string().min(1),
  durationMs: z.number().nonnegative(),
  volume: z.number().min(0).max(1),
});

const voiceSchema = z.object({
  path: z.string().min(1),
  durationMs: z.number().nonnegative(),
  volume: z.number().min(0).max(1),
});

const exportStatusSchema = z.enum([
  "not_exported",
  "exporting",
  "ready",
  "stale",
  "failed",
]);

const videoExportSchema = z.object({
  status: exportStatusSchema,
  path: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  durationMs: z.number().nonnegative(),
  fileSize: z.number().nonnegative(),
  createdAt: isoDateSchema,
  errorCode: z.string().nullable(),
});

const videoUploadSchema = z.object({
  mediaId: z.string().min(1),
  uploadUrl: z.string().min(1),
  expiresAt: isoDateSchema,
  status: z.enum(["initialized", "uploaded", "processing", "ready"]),
});

export const videoDraftSchema = z.object({
  schemaVersion: z.literal(VIDEO_DRAFT_SCHEMA_VERSION),
  id: uuidSchema,
  userId: z.string().min(1),
  clientPostId: uuidSchema,
  createdAt: isoDateSchema,
  updatedAt: isoDateSchema,
  lastStep: z.enum(["trim", "edit", "publish"]),
  source: sourceSchema,
  trim: trimSchema,
  cover: z.object({
    timeMs: z.number().nonnegative(),
    // Drafts written before P4 omit this; default keeps them on system frame.
    custom: z.boolean().default(false),
  }),
  fit: z.enum(["cover", "contain"]),
  overlays: z.object({
    text: z.array(textOverlaySchema).max(VIDEO_LIMITS.maxTextLayers),
    stickers: z.array(stickerOverlaySchema).max(VIDEO_LIMITS.maxStickerLayers),
    drawing: drawingSchema.nullable(),
  }),
  audio: z.object({
    originalVolume: z.number().min(0).max(1),
    music: musicSchema.nullable(),
    voice: voiceSchema.nullable(),
  }),
  caption: z.string().max(VIDEO_LIMITS.maxCaptionLength),
  export: videoExportSchema.nullable(),
  // Defaults keep drafts written before P2 readable (same schemaVersion).
  coverMediaId: z.string().min(1).nullable().default(null),
  upload: videoUploadSchema.nullable().default(null),
});

export const videoDraftIndexSchema = z
  .array(
    z.object({
      id: uuidSchema,
      updatedAt: isoDateSchema,
      durationMs: z.number().nonnegative(),
      coverPath: z.string().nullable(),
      captionPreview: z.string(),
      exportStatus: exportStatusSchema,
    }),
  )
  .max(VIDEO_LIMITS.maxDrafts);

export type CreateVideoDraftInput = {
  userId: string;
  source: VideoDraftSource;
  trim: VideoDraftTrim;
  id?: string;
  clientPostId?: string;
  now?: Date;
};

export function createVideoDraft(input: CreateVideoDraftInput): VideoDraft {
  const timestamp = (input.now ?? new Date()).toISOString();
  // Video ngang mặc định "contain" để giữ trọn nội dung với nền đen,
  // video dọc/vuông giữ "cover" như cũ.
  const uprightLandscape = (() => {
    const swap =
      input.source.rotationDegrees === 90 ||
      input.source.rotationDegrees === 270;
    const w = swap ? input.source.height : input.source.width;
    const h = swap ? input.source.width : input.source.height;
    return w > h;
  })();
  const draft: VideoDraft = {
    schemaVersion: VIDEO_DRAFT_SCHEMA_VERSION,
    id: input.id ?? createDraftId(),
    userId: input.userId,
    clientPostId: input.clientPostId ?? createDraftId(),
    createdAt: timestamp,
    updatedAt: timestamp,
    // E3: new drafts open the Editor hub directly; legacy "trim" drafts are
    // migrated to "edit" in `validateVideoDraft` below.
    lastStep: "edit",
    source: input.source,
    trim: input.trim,
    cover: { timeMs: 0, custom: false },
    fit: uprightLandscape ? "contain" : "cover",
    overlays: { text: [], stickers: [], drawing: null },
    audio: { originalVolume: 1, music: null, voice: null },
    caption: "",
    export: null,
    coverMediaId: null,
    upload: null,
  };
  return validateVideoDraft(draft);
}

export function validateVideoDraft(value: unknown): VideoDraft {
  const result = videoDraftSchema.safeParse(value);
  if (!result.success) {
    throw new VideoComposerError(
      "DRAFT_INVALID",
      result.error.issues[0]?.message ?? undefined,
    );
  }
  // E3: the trim screen is gone; hub owns trim. Legacy drafts migrate.
  // The zod schema still accepts "trim" so old JSON parses; the cast below
  // narrows to the new `VideoDraftLastStep` ("edit" | "publish").
  if (result.data.lastStep === "trim") {
    return { ...result.data, lastStep: "edit" } as VideoDraft;
  }
  return result.data as VideoDraft;
}

function schemaVersionOf(value: unknown): number | null {
  if (value === null || typeof value !== "object") return null;
  const version = (value as { schemaVersion?: unknown }).schemaVersion;
  return typeof version === "number" ? version : null;
}

export function parseVideoDraftJson(
  raw: string,
  expectedUserId?: string,
): VideoDraft {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new VideoComposerError("DRAFT_INVALID", "Draft file is not valid JSON");
  }

  const version = schemaVersionOf(value);
  if (version !== null && version > VIDEO_DRAFT_SCHEMA_VERSION) {
    throw new VideoComposerError(
      "DRAFT_VERSION_UNSUPPORTED",
      "This draft needs a newer app version",
    );
  }

  const draft = validateVideoDraft(value);
  if (expectedUserId !== undefined && draft.userId !== expectedUserId) {
    throw new VideoComposerError(
      "DRAFT_INVALID",
      "Draft belongs to another user",
    );
  }
  return draft;
}

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      index += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function serializeVideoDraft(draft: VideoDraft): string {
  const validated = validateVideoDraft(draft);
  const json = JSON.stringify(validated);
  if (utf8ByteLength(json) > VIDEO_LIMITS.maxDraftJsonBytes) {
    throw new VideoComposerError("DRAFT_TOO_LARGE");
  }
  return json;
}

export function parseVideoDraftIndex(raw: string): VideoDraftIndexEntry[] {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new VideoComposerError("DRAFT_INVALID", "Draft index is not valid JSON");
  }
  const result = videoDraftIndexSchema.safeParse(value);
  if (!result.success) {
    throw new VideoComposerError(
      "DRAFT_INVALID",
      result.error.issues[0]?.message ?? "Draft index is invalid",
    );
  }
  return result.data;
}

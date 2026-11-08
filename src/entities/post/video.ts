/**
 * Optional video metadata attached to a `Post` (spec §12.1).
 *
 * `PostMedia` keeps its `{ kind, url }` shape; this only adds playback details
 * for the 9:16 feed. Old posts omit `video`, so every reader must fall back to
 * the legacy 16:9 frame and no poster.
 */

import { z } from "zod";

export type PostVideo = {
  durationMs: number;
  width: number;
  height: number;
  thumbnailUrl: string;
  hasAudio: boolean;
};

export const postVideoSchema = z.object({
  durationMs: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  thumbnailUrl: z.string().url(),
  hasAudio: z.boolean(),
});

/** Old posts and posts without metadata keep the legacy frame. */
export const LEGACY_POST_ASPECT_RATIO = 16 / 9;

export function postVideoAspectRatio(
  video: PostVideo | null | undefined,
): number {
  if (!video || video.width <= 0 || video.height <= 0) {
    return LEGACY_POST_ASPECT_RATIO;
  }
  return video.width / video.height;
}

export function postVideoPosterUrl(
  video: PostVideo | null | undefined,
): string | null {
  return video?.thumbnailUrl ?? null;
}

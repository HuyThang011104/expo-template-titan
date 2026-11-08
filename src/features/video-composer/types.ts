/**
 * Route contract for `/video-composer`.
 *
 * Source media never travels through route params: a `draftId` points at a
 * persisted draft and `mode` only chooses the first step.
 */

export type VideoComposerMode = "capture" | "library";

export type VideoComposerParams = {
  draftId?: string;
  mode?: VideoComposerMode;
};

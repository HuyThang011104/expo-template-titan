/**
 * Mute list model (S3).
 *
 * Plain types, standalone (no entity-to-entity imports).
 * The settings list only needs a display snapshot; canonical muting state
 * lives in `entities/user` relationships.
 */

export type MutedUser = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
};

/**
 * Notification preferences model (G2.3, S4 expansion).
 *
 * Plain types, standalone (same discipline as `model.ts`).
 * `comment`/`message` are forward-reserved: stored + editable, applied to
 * whatever future kinds use them. `post` (new-post) notices follow `follow`.
 *
 * S4 adds `pushMaster` (gates every push), the new kind toggles
 * (`followRequest`/`reels`/`live`), the in-app preview switch, and the
 * `quietHours` schedule. Quiet hours is an object, so it has its own patch
 * path (`updateQuietHours`) while every other key stays boolean.
 */

import type { NotificationKind } from "./model";

export type QuietHours = {
  enabled: boolean;
  /** 24h "HH:MM" start. */
  start: string;
  /** 24h "HH:MM" end (next day when earlier than start). */
  end: string;
};

/** Keys gated by an inbox kind (existing five, unchanged). */
export type NotifPrefKey = "like" | "follow" | "comment" | "mention" | "message";

/** Boolean keys editable from the Notifications screen (S4). */
export type NotifToggleKey =
  | "pushMaster"
  | NotifPrefKey
  | "followRequest"
  | "reels"
  | "live"
  | "previewInApp";

export type NotifPrefs = Record<NotifToggleKey, boolean> & {
  quietHours: QuietHours;
};

export const DEFAULT_QUIET_HOURS: QuietHours = {
  enabled: false,
  start: "22:00",
  end: "07:00",
};

export const DEFAULT_NOTIF_PREFS: NotifPrefs = {
  pushMaster: true,
  like: true,
  follow: true,
  comment: true,
  mention: true,
  message: true,
  followRequest: true,
  reels: true,
  live: true,
  previewInApp: true,
  quietHours: { ...DEFAULT_QUIET_HOURS },
};

/**
 * Which pref gates a notification kind. `post` (someone shared) follows the
 * `follow` toggle — those notices only exist for followed authors.
 */
export function prefKeyForKind(kind: NotificationKind): NotifPrefKey {
  switch (kind) {
    case "like":
      return "like";
    case "follow":
      return "follow";
    case "mention":
      return "mention";
    case "post":
      return "follow";
  }
}

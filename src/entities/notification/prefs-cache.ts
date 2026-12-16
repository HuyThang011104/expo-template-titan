/**
 * Notification preferences canonical cache (G2.3, S4 expansion).
 *
 * - Only file allowed to `setQueryData(queryKeys.notifPrefs())`.
 * - `updateNotifPref` is read → optimistic flip → server wins → rollback,
 *   then invalidates the inbox list so a killed kind disappears at once.
 * - `updateQuietHours` follows the same discipline but never touches the
 *   inbox (quiet hours only mute push delivery, not which notices exist).
 * - `isKindMuted` is a pure cache read for client-side list filtering
 *   (backup when the server echo lags); unknown prefs fail open.
 */

import type { QueryClient } from "@tanstack/react-query";

import { logger } from "@/shared/observability/logger";
import { queryKeys } from "@/shared/query";

import { updateNotifPrefsRemote } from "./api-prefs";
import type { NotificationKind } from "./model";
import {
  DEFAULT_NOTIF_PREFS,
  prefKeyForKind,
  type NotifPrefs,
  type NotifToggleKey,
  type QuietHours,
} from "./prefs";
import { parseUpdateNotifPrefsInput } from "./prefs-schema";

/** Overwrite the canonical prefs. */
export function setNotifPrefs(qc: QueryClient, prefs: NotifPrefs): void {
  qc.setQueryData(queryKeys.notifPrefs(), prefs);
}

/** Read the canonical prefs, defaulting to all-on (no fetch). */
export function getNotifPrefs(qc: QueryClient): NotifPrefs {
  return (
    qc.getQueryData<NotifPrefs>(queryKeys.notifPrefs()) ?? {
      ...DEFAULT_NOTIF_PREFS,
      quietHours: { ...DEFAULT_NOTIF_PREFS.quietHours },
    }
  );
}

/** Whether a kind is currently muted in the cached prefs. */
export function isKindMuted(qc: QueryClient, kind: NotificationKind): boolean {
  return getNotifPrefs(qc)[prefKeyForKind(kind)] === false;
}

export type UpdateNotifPrefOptions = {
  updateRemote?: typeof updateNotifPrefsRemote;
};

/**
 * Flip one boolean pref with optimistic update; all callers must use this.
 * Throws on invalid input or transport/HTTP errors (callers show inline
 * retry); the inbox list invalidates on success so the killed kind
 * disappears without a manual refetch.
 */
export async function updateNotifPref(
  qc: QueryClient,
  key: NotifToggleKey,
  enabled: boolean,
  opts: UpdateNotifPrefOptions = {},
): Promise<NotifPrefs> {
  const prev = getNotifPrefs(qc);
  const input = parseUpdateNotifPrefsInput({ [key]: enabled });
  if (!input) throw new Error("Cài đặt chưa hợp lệ.");
  setNotifPrefs(qc, { ...prev, [key]: enabled });

  const remote = opts.updateRemote ?? updateNotifPrefsRemote;
  try {
    const server = await remote({ [key]: enabled });
    if (server) {
      setNotifPrefs(qc, server);
      void qc.invalidateQueries({ queryKey: queryKeys.notifications() });
      return server;
    }
  } catch {
    // Fall through to rollback below.
  }
  setNotifPrefs(qc, prev);
  logger.warn("[notification] prefs update failed, rolled back", { key });
  throw new Error("Couldn't save your settings. Tap to retry.");
}

/**
 * Save the quiet-hours schedule (optimistic + rollback). Deliberately does
 * not invalidate the inbox: the window changes delivery, not the notice set.
 */
export async function updateQuietHours(
  qc: QueryClient,
  next: QuietHours,
  opts: UpdateNotifPrefOptions = {},
): Promise<NotifPrefs> {
  const prev = getNotifPrefs(qc);
  const input = parseUpdateNotifPrefsInput({ quietHours: next });
  if (!input) throw new Error("Cài đặt chưa hợp lệ.");
  setNotifPrefs(qc, { ...prev, quietHours: next });

  const remote = opts.updateRemote ?? updateNotifPrefsRemote;
  try {
    const server = await remote({ quietHours: next });
    if (server) {
      setNotifPrefs(qc, server);
      return server;
    }
  } catch {
    // Fall through to rollback below.
  }
  setNotifPrefs(qc, prev);
  logger.warn("[notification] quiet hours update failed, rolled back");
  throw new Error("Couldn't save quiet hours. Tap to retry.");
}

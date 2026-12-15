/**
 * Typed API + realtime endpoint builders.
 *
 * - Base URLs come from `env` (explicit `EXPO_PUBLIC_*` wins, per-profile EAS env after that).
 * - `client` joins paths with the API base; these builders only shape paths.
 * - No fetching here; features call through `client` or entity `api.ts` files.
 */

import { env } from "../config/env";

export const apiBaseUrl = env.apiUrl;

function encode(value: string): string {
  return encodeURIComponent(value);
}

export const endpoints = {
  session: () => "/auth/session",
  refresh: () => "/auth/refresh",
  me: () => "/users/me",
  updateMe: () => "/users/me",
  meProfile: () => "/api/me/profile",
  userProfile: (id: string) => `/api/profiles/${encode(id)}`,
  replaceSocialLinks: () => "/api/me/profile/social-links",
  updatePrivacy: () => "/users/me/privacy",
  user: (id: string) => `/users/${encode(id)}`,
  /** Structural author resolve for backend feed items (`actorId`). */
  postAuthor: (id: string) => `/api/users/${encode(id)}`,
  userByHandle: (handle: string) => `/users/handle/${encode(handle)}`,
  userPosts: (id: string, cursor?: string | null) =>
    cursor ? `/users/${encode(id)}/posts?cursor=${encode(cursor)}` : `/users/${encode(id)}/posts`,
  followers: (id: string) => `/users/${encode(id)}/followers`,
  userFollowers: (id: string, cursor?: string | null) =>
    cursor
      ? `/users/${encode(id)}/followers?cursor=${encode(cursor)}`
      : `/users/${encode(id)}/followers`,
  userFollowing: (id: string, cursor?: string | null) =>
    cursor
      ? `/users/${encode(id)}/following?cursor=${encode(cursor)}`
      : `/users/${encode(id)}/following`,
  followUser: (id: string) => `/users/${encode(id)}/follow`,
  unfollowUser: (id: string) => `/users/${encode(id)}/unfollow`,
  followRequests: (cursor?: string | null) =>
    cursor ? `/follow-requests?cursor=${encode(cursor)}` : "/follow-requests",
  approveFollowRequest: (followerId: string) =>
    `/follow-requests/${encode(followerId)}/approve`,
  rejectFollowRequest: (followerId: string) =>
    `/follow-requests/${encode(followerId)}/reject`,
  userRelationship: (id: string) => `/users/${encode(id)}/relationship`,
  blockUser: (id: string) => `/users/${encode(id)}/block`,
  unblockUser: (id: string) => `/users/${encode(id)}/unblock`,
  muteUser: (id: string) => `/users/${encode(id)}/mute`,
  unmuteUser: (id: string) => `/users/${encode(id)}/unmute`,
  blocks: () => "/blocks",
  mutes: () => "/mutes",
  reports: () => "/reports",
  post: (id: string) => `/posts/${encode(id)}`,
  contentPost: (id: string) => `/api/content/posts/${encode(id)}`,
  createContentPost: () => "/api/content/posts",
  homeFeed: (cursor?: string | null) =>
    cursor ? `/api/feed/home-main?cursor=${encode(cursor)}` : "/api/feed/home-main",
  /** TBD-backend: proposed reels feed (spec `docs/spec/reels.md` §0.2). No OpenAPI yet. */
  reelsFeed: (cursor?: string | null) =>
    cursor ? `/api/feed/reels?cursor=${encode(cursor)}` : "/api/feed/reels",
  /** TBD-backend: proposed view beacon `POST /posts/:id/view`. No OpenAPI yet. */
  postView: (id: string) => `/posts/${encode(id)}/view`,
  mediaVideoInit: () => "/api/media/videos/init",
  mediaVideoNotifyUploaded: (id: string) =>
    `/api/media/videos/${encode(id)}/notify-uploaded`,
  mediaImagePresign: () => "/api/media/images/presign",
  media: (id: string) => `/api/media/${encode(id)}`,
  mediaConfirm: (id: string) => `/api/media/${encode(id)}/confirm`,
  search: (q: string, cursor?: string | null) => {
    const base = `/search?q=${encode(q.trim())}`;
    return cursor ? `${base}&cursor=${encode(cursor)}` : base;
  },
  trending: () => "/trending",
  likePost: (id: string) => `/posts/${encode(id)}/like`,
  postComments: (postId: string, cursor?: string | null) =>
    cursor
      ? `/posts/${encode(postId)}/comments?cursor=${encode(cursor)}`
      : `/posts/${encode(postId)}/comments`,
  createComment: (postId: string) => `/posts/${encode(postId)}/comments`,
  likeComment: (id: string) => `/comments/${encode(id)}/like`,
  savedPosts: (cursor?: string | null) =>
    cursor ? `/saved?cursor=${encode(cursor)}` : "/saved",
  savePost: (id: string) => `/saved/${encode(id)}`,
  unsavePost: (id: string) => `/saved/${encode(id)}`,
  hashtag: (tag: string, cursor?: string | null) => {
    const base = `/hashtag/${encode(tag.trim().toLowerCase())}`;
    return cursor ? `${base}?cursor=${encode(cursor)}` : base;
  },
  repost: (id: string) => `/posts/${encode(id)}/repost`,
  uploadSessions: (kind?: "image" | "video") =>
    kind === "video" ? "/uploads?kind=video" : "/uploads",
  devices: () => "/devices",
  conversation: (id: string) => `/conversations/${encode(id)}`,
  conversationMessages: (id: string, cursor?: string | null) =>
    cursor
      ? `/conversations/${encode(id)}/messages?cursor=${encode(cursor)}`
      : `/conversations/${encode(id)}/messages`,
  conversationRead: (id: string) => `/conversations/${encode(id)}/read`,
  userPresence: (id: string) => `/users/${encode(id)}/presence`,
  notifications: (cursor?: string | null) =>
    cursor ? `/notifications?cursor=${encode(cursor)}` : "/notifications",
  markNotificationRead: (id: string) => `/notifications/${encode(id)}/read`,
  notifPrefs: () => "/notif-prefs",
  storagePrefs: () => "/storage/preferences",
  storageUsage: () => "/storage/usage",
  storageClear: () => "/storage/clear",
  sessions: () => "/sessions",
  revokeSession: (id: string) => `/sessions/${encode(id)}`,
  changePassword: () => "/auth/change-password",
  twoFactorStatus: () => "/auth/2fa/status",
  twoFactorEnable: () => "/auth/2fa/enable",
  twoFactorConfirm: () => "/auth/2fa/confirm",
  twoFactorDisable: () => "/auth/2fa/disable",
  loginAlerts: () => "/auth/login-alerts",
  deactivate: () => "/users/me/deactivate",
  deleteMe: () => "/users/me",
  exportMe: () => "/users/me/export",
};

/** Absolute URL for non-`client` callers (upload targets, link previews). */
export function absoluteUrl(path: string): string {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${apiBaseUrl}${suffix}`;
}

/** WS base: explicit override wins, otherwise derive from the API base. */
export function wsBaseUrl(): string {
  if (env.wsUrl) return env.wsUrl;
  if (apiBaseUrl.startsWith("https://")) return apiBaseUrl.replace(/^https:\/\//, "wss://");
  if (apiBaseUrl.startsWith("http://")) return apiBaseUrl.replace(/^http:\/\//, "ws://");
  return apiBaseUrl;
}

/** Realtime entrypoint, e.g. `wss://…/realtime`. */
export function realtimeUrl(path = "/realtime"): string {
  const base = wsBaseUrl().replace(/\/$/, "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${base}${suffix}`;
}

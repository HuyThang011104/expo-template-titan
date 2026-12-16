/**
 * User model — plain types.
 *
 * No imports, so the model stays standalone.
 * Validated in `schema.ts`, fetched in `api.ts`.
 */

export type UserId = string;

export type User = {
  id: UserId;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  /** G2.1 editable profile fields (null = unset). */
  bio: string | null;
  coverUrl: string | null;
  link: string | null;
  /** G2.3 privacy settings (always present; defaults in `privacy.ts`). */
  privacySettings: PrivacySettings;
};

/** Who may message/tag/mention me. `following` = people I follow. */
export type MessageAudience = "everyone" | "following" | "none";

export type TagAudience = "everyone" | "following" | "none";

export type MentionAudience = "everyone" | "following" | "none";

/** Who may see my posts. `followers` = followers-only (gated like private). */
export type PostVisibility = "public" | "followers";

/** Who may view my stories/reels. `close_friends` is a mock-first audience. */
export type StoryAudience = "everyone" | "followers" | "close_friends";

/** How strongly sensitive content is filtered from my surfaces. */
export type SensitiveContentFilter = "allow" | "limit" | "hide";

export type PrivacySettings = {
  messageAudience: MessageAudience;
  postVisibility: PostVisibility;
  tagAudience: TagAudience;
  /** Private account: posts gate to followers (S3). */
  isPrivate: boolean;
  mentionAudience: MentionAudience;
  storyAudience: StoryAudience;
  sensitiveFilter: SensitiveContentFilter;
};

export const SOCIAL_PLATFORMS = ["facebook", "tiktok", "github", "website"] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export type SocialLink = {
  platform: SocialPlatform;
  url: string;
};

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  messageAudience: "everyone",
  postVisibility: "public",
  tagAudience: "everyone",
  isPrivate: false,
  mentionAudience: "everyone",
  storyAudience: "everyone",
  sensitiveFilter: "allow",
};

/** Minimal author snapshot duplicated on post/comment wire items. */
export type UserAuthorSnapshot = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
};

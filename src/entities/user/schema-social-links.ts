import { z } from "zod";

import { logger } from "@/shared/observability/logger";

import { SOCIAL_PLATFORMS, type SocialLink, type SocialPlatform } from "./model";

const wirePlatformSchema = z.enum([
  "facebook",
  "instagram",
  "github",
  "linkedin",
  "website",
  "other",
]);

const wireSocialLinkSchema = z.object({
  platform: wirePlatformSchema,
  label: z.string().nullable().optional(),
  url: z.string(),
  displayOrder: z.number().optional(),
});

export type SocialLinkDrafts = Record<SocialPlatform, string>;

export type SocialLinkWire = {
  platform: "facebook" | "github" | "website" | "other";
  label: string | null;
  url: string;
  displayOrder: number;
};

function hasScheme(value: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value);
}

export function normalizeSocialUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const candidate = hasScheme(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function mapWireSocialLink(data: unknown): { link: SocialLink; order: number } | null {
  const result = wireSocialLinkSchema.safeParse(data);
  if (!result.success) return null;
  const url = normalizeSocialUrl(result.data.url);
  if (!url) return null;
  const order = result.data.displayOrder ?? 0;

  switch (result.data.platform) {
    case "facebook":
      return { link: { platform: "facebook", url }, order };
    case "github":
      return { link: { platform: "github", url }, order };
    case "website":
      return { link: { platform: "website", url }, order };
    case "other": {
      const label = (result.data.label ?? "").toLowerCase();
      let host = "";
      try {
        host = new URL(url).hostname.toLowerCase();
      } catch {
        host = "";
      }
      if (label.includes("tiktok") || host.includes("tiktok.")) {
        return { link: { platform: "tiktok", url }, order };
      }
      return null;
    }
    default:
      return null;
  }
}

export function parseSocialLinks(data: unknown): SocialLink[] {
  if (!Array.isArray(data)) {
    logger.warn("[entity] schema parse failed", { entity: "user-social-links" });
    return [];
  }

  const mapped = data
    .map((item, index) => {
      const parsed = mapWireSocialLink(item);
      if (!parsed) return null;
      return { ...parsed, index };
    })
    .filter((item): item is { link: SocialLink; order: number; index: number } => item !== null)
    .sort((a, b) => a.order - b.order || a.index - b.index);

  const byPlatform = new Map<SocialPlatform, SocialLink>();
  for (const item of mapped) {
    if (!byPlatform.has(item.link.platform)) byPlatform.set(item.link.platform, item.link);
  }

  return SOCIAL_PLATFORMS.flatMap((platform) => {
    const link = byPlatform.get(platform);
    return link ? [link] : [];
  });
}

export function parseSocialLinkDrafts(drafts: SocialLinkDrafts): SocialLink[] | null {
  const links: SocialLink[] = [];
  for (const platform of SOCIAL_PLATFORMS) {
    const raw = drafts[platform].trim();
    if (raw.length === 0) continue;
    const url = normalizeSocialUrl(raw);
    if (!url) return null;
    links.push({ platform, url });
  }
  return links;
}

export function toSocialLinkDrafts(links: SocialLink[]): SocialLinkDrafts {
  const drafts = Object.fromEntries(
    SOCIAL_PLATFORMS.map((platform) => [platform, ""]),
  ) as SocialLinkDrafts;
  for (const link of links) drafts[link.platform] = link.url;
  return drafts;
}

export function serializeSocialLinks(links: SocialLink[]): SocialLinkWire[] {
  return links.map((link, displayOrder) =>
    link.platform === "tiktok"
      ? { platform: "other", label: "TikTok", url: link.url, displayOrder }
      : { platform: link.platform, label: null, url: link.url, displayOrder },
  );
}

import { client } from "@/shared/api";
import { endpoints } from "@/shared/api/endpoints";

import type { SocialLink } from "./model";
import { parseSocialLinks, serializeSocialLinks } from "./schema-social-links";

export type SocialLinksFetchOptions = {
  fetchImpl?: typeof fetch;
};

function unwrapProfileData(body: unknown): Record<string, unknown> | null {
  if (body === null || typeof body !== "object") return null;
  if ("data" in body) {
    const data = (body as { data: unknown }).data;
    if (data !== null && typeof data === "object") return data as Record<string, unknown>;
  }
  return body as Record<string, unknown>;
}

export async function fetchMySocialLinks(
  opts: SocialLinksFetchOptions = {},
): Promise<SocialLink[]> {
  const body = await client.get<unknown>(endpoints.meProfile(), {
    fetchImpl: opts.fetchImpl,
  });
  return parseSocialLinks(unwrapProfileData(body)?.["socialLinks"]);
}

export async function fetchUserSocialLinks(
  userId: string,
  opts: SocialLinksFetchOptions = {},
): Promise<SocialLink[]> {
  const body = await client.get<unknown>(endpoints.userProfile(userId), {
    fetchImpl: opts.fetchImpl,
  });
  return parseSocialLinks(unwrapProfileData(body)?.["socialLinks"]);
}

export async function replaceMySocialLinksRemote(
  links: SocialLink[],
  opts: SocialLinksFetchOptions = {},
): Promise<SocialLink[]> {
  await client.put<unknown>(
    endpoints.replaceSocialLinks(),
    { links: serializeSocialLinks(links) },
    { fetchImpl: opts.fetchImpl },
  );
  return links;
}

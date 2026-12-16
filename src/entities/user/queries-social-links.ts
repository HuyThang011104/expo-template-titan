import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/shared/query";

import {
  fetchMySocialLinks,
  fetchUserSocialLinks,
  replaceMySocialLinksRemote,
  type SocialLinksFetchOptions,
} from "./api-social-links";
import { parseSocialLinkDrafts, type SocialLinkDrafts } from "./schema-social-links";

export type ReplaceSocialLinksInput = {
  userId: string;
  drafts: SocialLinkDrafts;
};

export function useMySocialLinks(opts: SocialLinksFetchOptions = {}) {
  return useQuery({
    queryKey: queryKeys.mySocialLinks(),
    queryFn: () => fetchMySocialLinks(opts),
    staleTime: 30_000,
  });
}

export function useUserSocialLinks(userId: string, opts: SocialLinksFetchOptions = {}) {
  return useQuery({
    queryKey: queryKeys.userSocialLinks(userId),
    queryFn: () => fetchUserSocialLinks(userId, opts),
    staleTime: 30_000,
    enabled: userId.length > 0,
  });
}

export function useReplaceSocialLinks(opts: SocialLinksFetchOptions = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ReplaceSocialLinksInput) => {
      const links = parseSocialLinkDrafts(input.drafts);
      if (!links) throw new Error("Enter a valid link URL.");
      return replaceMySocialLinksRemote(links, opts);
    },
    onSuccess: (links, input) => {
      qc.setQueryData(queryKeys.mySocialLinks(), links);
      qc.setQueryData(queryKeys.userSocialLinks(input.userId), links);
    },
  });
}

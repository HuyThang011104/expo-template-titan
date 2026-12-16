/**
 * Privacy settings screen (S3 privacy expansion).
 *
 * - Reads the viewer's `privacySettings` from the canonical `useMe`.
 * - Each option saves immediately (PATCH /users/me/privacy, partial); the
 *   canonical user overwrites everywhere and visible lists invalidate so a
 *   flip (e.g. public → followers) takes effect at once.
 * - `following` means people the viewer follows (checkable outgoing status).
 * - A pending mutation locks only its own row (`pendingValue`), never the
 *   whole screen; failures surface inline with per-row retry (tap again).
 * - TestIDs `privacy-message/posts/tag` from G2.3 are kept.
 */

import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  useMe,
  useUpdatePrivacy,
  type MentionAudience,
  type MessageAudience,
  type PostVisibility,
  type SensitiveContentFilter,
  type StoryAudience,
  type TagAudience,
  type UpdatePrivacyPayload,
} from "@/entities/user";
import { hrefs } from "@/shared/navigation/hrefs";
import { Divider, ErrorState, LoadingState, Screen, Text } from "@/shared/ui";

import { logPrivacySettingsOpen } from "../analytics";
import { AudienceOptionGroup } from "../components/audience-option-group";
import { SettingsRow } from "../components/settings-row";
import { SettingsSection } from "../components/settings-section";

const AUDIENCE_OPTIONS: { value: MessageAudience; label: string; description: string }[] = [
  { value: "everyone", label: "Everyone", description: "Anyone is allowed" },
  { value: "following", label: "People I follow", description: "Only people you follow" },
  { value: "none", label: "Nobody", description: "Turned off completely" },
];

const POST_OPTIONS: { value: PostVisibility; label: string; description: string }[] = [
  { value: "public", label: "Everyone", description: "Public posts for all" },
  {
    value: "followers",
    label: "Followers",
    description: "Only followers can see your posts",
  },
];

const STORY_OPTIONS: { value: StoryAudience; label: string; description: string }[] = [
  { value: "everyone", label: "Everyone", description: "Anyone can view your stories" },
  {
    value: "followers",
    label: "Followers",
    description: "Only followers can view your stories",
  },
  {
    value: "close_friends",
    label: "Close friends",
    description: "Only your close friends list",
  },
];

const SENSITIVE_OPTIONS: { value: SensitiveContentFilter; label: string; description: string }[] = [
  { value: "allow", label: "Allow", description: "Show everything as posted" },
  { value: "limit", label: "Limit", description: "Warn before sensitive content" },
  { value: "hide", label: "Hide", description: "Hide the most sensitive content" },
];

type PendingTarget = { key: keyof UpdatePrivacyPayload; value: string | null } | null;

/** Row key being saved (radio groups only ever save strings; toggle has none). */
function pendingRadioValue(pending: PendingTarget, key: keyof UpdatePrivacyPayload): string | null {
  return pending?.key === key ? pending.value : null;
}

export function PrivacySettingsScreen() {
  const me = useMe();
  const update = useUpdatePrivacy();
  const [pending, setPending] = useState<PendingTarget>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    logPrivacySettingsOpen();
  }, []);

  if (me.isPending) {
    return (
      <Screen testID="privacy-settings-screen">
        <LoadingState label="Loading privacy settings" testID="privacy-settings-loading" />
      </Screen>
    );
  }

  if (me.isError || !me.data) {
    return (
      <Screen testID="privacy-settings-screen">
        <ErrorState
          title="Couldn't load privacy settings"
          message="Check your connection and try again."
          testID="privacy-settings-error-state"
          retryTestID="privacy-settings-retry-button"
          onRetry={() => {
            void me.refetch();
          }}
        />
      </Screen>
    );
  }

  const privacy = me.data.privacySettings;

  const save = (patch: UpdatePrivacyPayload): void => {
    const key = Object.keys(patch)[0] as keyof UpdatePrivacyPayload;
    const value = patch[key];
    setError(null);
    setPending({ key, value: typeof value === "string" ? value : null });
    update.mutate(patch, {
      onSettled: () => {
        setPending(null);
      },
      onError: () => {
        setError("Couldn't save your settings. Tap an option to retry.");
      },
    });
  };

  return (
    <Screen testID="privacy-settings-screen" scroll>
      <View style={styles.root}>
        <SettingsSection
          label="Account privacy"
          hint="A private account gates your posts to followers."
          testID="privacy-group-account"
        >
          <SettingsRow
            title="Private account"
            subtitle="Only followers can see your posts"
            icon="lock"
            switchValue={privacy.isPrivate}
            switchPending={pending?.key === "isPrivate"}
            testID="privacy-private-account"
            onToggle={(isPrivate) => {
              save({ isPrivate });
            }}
          />
        </SettingsSection>
        <SettingsSection label="Messages" testID="privacy-group-messages">
          <AudienceOptionGroup<MessageAudience>
            title="Who can message you"
            options={AUDIENCE_OPTIONS}
            selected={privacy.messageAudience}
            pending={false}
            pendingValue={pendingRadioValue(pending, "messageAudience") as MessageAudience | null}
            testID="privacy-message"
            onSelect={(messageAudience) => {
              save({ messageAudience });
            }}
          />
        </SettingsSection>
        <SettingsSection label="Posts & tagging" testID="privacy-group-posts">
          <AudienceOptionGroup<PostVisibility>
            title="Who can see your posts"
            options={POST_OPTIONS}
            selected={privacy.postVisibility}
            pending={false}
            pendingValue={pendingRadioValue(pending, "postVisibility") as PostVisibility | null}
            testID="privacy-posts"
            onSelect={(postVisibility) => {
              save({ postVisibility });
            }}
          />
          <Divider inset={4} />
          <AudienceOptionGroup<TagAudience>
            title="Who can tag you"
            options={AUDIENCE_OPTIONS}
            selected={privacy.tagAudience}
            pending={false}
            pendingValue={pendingRadioValue(pending, "tagAudience") as TagAudience | null}
            testID="privacy-tag"
            onSelect={(tagAudience) => {
              save({ tagAudience });
            }}
          />
          <Divider inset={4} />
          <AudienceOptionGroup<MentionAudience>
            title="Who can mention you"
            options={AUDIENCE_OPTIONS}
            selected={privacy.mentionAudience}
            pending={false}
            pendingValue={pendingRadioValue(pending, "mentionAudience") as MentionAudience | null}
            testID="privacy-mention"
            onSelect={(mentionAudience) => {
              save({ mentionAudience });
            }}
          />
          <Divider inset={4} />
          <AudienceOptionGroup<StoryAudience>
            title="Who can view your stories"
            options={STORY_OPTIONS}
            selected={privacy.storyAudience}
            pending={false}
            pendingValue={pendingRadioValue(pending, "storyAudience") as StoryAudience | null}
            testID="privacy-story"
            onSelect={(storyAudience) => {
              save({ storyAudience });
            }}
          />
        </SettingsSection>
        <SettingsSection label="Safety" testID="privacy-group-safety">
          <SettingsRow
            title="Blocked & muted"
            subtitle="Accounts you have blocked or muted"
            icon="eyeOff"
            testID="privacy-row-blocked"
            onPress={() => {
              router.push(hrefs.privacyBlocked());
            }}
          />
          <Divider inset={4} />
          <SettingsRow
            title="Follow requests"
            subtitle="Approve people who want to follow you"
            icon="plus"
            testID="privacy-row-follow-requests"
            onPress={() => {
              router.push(hrefs.followRequests());
            }}
          />
        </SettingsSection>
        <SettingsSection
          label="Sensitive content"
          hint="Filtering never hides posts from accounts you follow."
          testID="privacy-group-sensitive"
        >
          <AudienceOptionGroup<SensitiveContentFilter>
            title="Filter sensitive content"
            options={SENSITIVE_OPTIONS}
            selected={privacy.sensitiveFilter}
            pending={false}
            pendingValue={
              pendingRadioValue(pending, "sensitiveFilter") as SensitiveContentFilter | null
            }
            testID="privacy-sensitive"
            onSelect={(sensitiveFilter) => {
              save({ sensitiveFilter });
            }}
          />
        </SettingsSection>
        {error ? (
          <Text variant="caption" color="danger" testID="privacy-settings-error" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 16,
  },
  error: {
    paddingHorizontal: 16,
  },
});

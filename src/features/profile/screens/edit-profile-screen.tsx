/**
 * Edit profile screen (G2.1, `formSheet`).
 *
 * - Prefills from `useMe` (GET /users/me) and `useMySocialLinks`.
 * - Edits displayName/bio/avatar/cover and replaces social links, so header +
 *   search + comment + inbox update together.
 * - Avatar/cover pickers validate format/size inline and keep the old image
 *   on failure; URL pasting must be a valid URL.
 * - Only reachable from own profile (screens gate the entry button);
 *   unknown profile shows a fallback, never a crash.
 */

import { router, Stack } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  SOCIAL_PLATFORMS,
  toSocialLinkDrafts,
  useMe,
  useMySocialLinks,
  useReplaceSocialLinks,
  useUpdateProfile,
  type SocialLink,
  type SocialLinkDrafts,
  type SocialPlatform,
  type User,
} from "@/entities/user";
import { pickFromLibrary } from "@/shared/media/picker";
import { Button, Input, LoadingState, Screen, Text, useTheme } from "@/shared/ui";

import {
  validateProfileForm,
  validateProfileImage,
  type ProfileFormErrors,
} from "../validation";

const SOCIAL_FIELDS: {
  platform: SocialPlatform;
  label: string;
  placeholder: string;
}[] = [
  { platform: "facebook", label: "Facebook", placeholder: "https://facebook.com/…" },
  { platform: "tiktok", label: "TikTok", placeholder: "https://tiktok.com/@…" },
  { platform: "github", label: "GitHub", placeholder: "https://github.com/…" },
  { platform: "website", label: "Website", placeholder: "https://…" },
];

export function handleEditProfileDismiss(): void {
  if (router.canDismiss()) {
    router.dismiss();
    return;
  }
  router.replace("/");
}

export function EditProfileScreen() {
  const me = useMe();
  const socialLinks = useMySocialLinks();

  if (me.isPending || socialLinks.isPending) {
    return (
      <Screen style={styles.center} testID="edit-profile-screen">
        <LoadingState label="Loading profile" testID="edit-profile-loading" />
      </Screen>
    );
  }

  if (me.isError || !me.data) {
    return (
      <Screen style={styles.center} testID="edit-profile-screen">
        <Text variant="h3">Profile</Text>
        <Text variant="body" color="textSecondary">
          Couldn&apos;t load your profile.
        </Text>
        <Button
          title="Retry"
          testID="edit-profile-retry-button"
          onPress={() => {
            void me.refetch();
          }}
        />
        <Button
          title="Dismiss"
          variant="secondary"
          testID="edit-profile-dismiss-button"
          onPress={handleEditProfileDismiss}
        />
      </Screen>
    );
  }

  if (socialLinks.isError) {
    return (
      <Screen style={styles.center} testID="edit-profile-screen">
        <Text variant="h3">Social links</Text>
        <Text variant="body" color="textSecondary">
          Couldn&apos;t load your social links.
        </Text>
        <Button
          title="Retry"
          testID="edit-profile-social-retry-button"
          onPress={() => {
            void socialLinks.refetch();
          }}
        />
        <Button
          title="Dismiss"
          variant="secondary"
          testID="edit-profile-dismiss-button"
          onPress={handleEditProfileDismiss}
        />
      </Screen>
    );
  }

  return (
    <EditProfileBody
      initial={me.data}
      initialSocialLinks={socialLinks.data ?? []}
    />
  );
}

function EditProfileBody({
  initial,
  initialSocialLinks,
}: {
  initial: User;
  initialSocialLinks: SocialLink[];
}) {
  const theme = useTheme();
  const update = useUpdateProfile();
  const replaceSocialLinks = useReplaceSocialLinks();
  const [displayName, setDisplayName] = useState(initial.displayName);
  const [bio, setBio] = useState(initial.bio ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initial.avatarUrl);
  const [coverUrl, setCoverUrl] = useState<string | null>(initial.coverUrl);
  const [socialLinks, setSocialLinks] = useState<SocialLinkDrafts>(() => {
    const drafts = toSocialLinkDrafts(initialSocialLinks);
    if (drafts.website.length === 0 && initial.link) drafts.website = initial.link;
    return drafts;
  });
  const [errors, setErrors] = useState<ProfileFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [picking, setPicking] = useState<"avatar" | "cover" | null>(null);
  const isSaving = update.isPending || replaceSocialLinks.isPending;

  const values = { displayName, bio, avatarUrl, coverUrl, link: "", socialLinks };
  const trimmedName = displayName.trim();
  const canSave =
    trimmedName.length > 0 &&
    trimmedName.length <= 50 &&
    bio.trim().length <= 160 &&
    SOCIAL_PLATFORMS.every((platform) => {
      const raw = socialLinks[platform].trim();
      return raw.length === 0 || errors[platform] === undefined;
    }) &&
    !isSaving &&
    picking === null;

  function setSocialLink(platform: SocialPlatform, next: string): void {
    setSocialLinks((prev) => ({ ...prev, [platform]: next }));
    if (errors[platform]) {
      setErrors((prev) => ({ ...prev, [platform]: undefined }));
    }
    if (replaceSocialLinks.isError) replaceSocialLinks.reset();
  }

  async function pickImage(kind: "avatar" | "cover"): Promise<void> {
    setPicking(kind);
    setSubmitError(null);
    try {
      const picked = await pickFromLibrary("images", { allowsMultiple: false, quality: 0.8 });
      const first = picked[0];
      if (!first) return;
      const invalid = validateProfileImage(first);
      if (invalid) {
        // Keep the old image; surface inline, never blank the field.
        setErrors((prev) => ({
          ...prev,
          [kind === "avatar" ? "avatarUrl" : "coverUrl"]: invalid,
        }));
        return;
      }
      setErrors((prev) => {
        const next = { ...prev };
        delete next[kind === "avatar" ? "avatarUrl" : "coverUrl"];
        return next;
      });
      if (kind === "avatar") setAvatarUrl(first.uri);
      else setCoverUrl(first.uri);
    } finally {
      setPicking(null);
    }
  }

  const save = (): void => {
    setSubmitError(null);
    const fieldErrors = validateProfileForm(values);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;
    void (async () => {
      try {
        await update.mutateAsync(values);
        await replaceSocialLinks.mutateAsync({
          userId: initial.id,
          drafts: socialLinks,
        });
        handleEditProfileDismiss();
      } catch {
        setSubmitError("Couldn't save your profile. Tap Save to retry.");
      }
    })();
  };

  return (
    <Screen testID="edit-profile-screen">
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Button
              title="Cancel"
              variant="ghost"
              size="sm"
              testID="edit-profile-cancel-button"
              disabled={isSaving}
              onPress={handleEditProfileDismiss}
            />
          ),
          headerRight: () => (
            <Button
              title={isSaving ? "Saving…" : "Save"}
              variant="primary"
              size="sm"
              testID="edit-profile-save-button"
              disabled={!canSave}
              loading={isSaving}
              style={{ borderRadius: theme.radius.full }}
              onPress={save}
            />
          ),
        }}
      />
      <View style={styles.root}>
        <Input
          label="Name"
          value={displayName}
          onChangeText={(next) => {
            setDisplayName(next);
            if (errors.displayName) setErrors((p) => ({ ...p, displayName: undefined }));
            if (update.isError) update.reset();
          }}
          placeholder="Display name"
          maxLength={50}
          editable={!isSaving}
          testID="edit-profile-name-input"
          error={errors.displayName}
        />
        <Input
          label="Bio"
          value={bio}
          onChangeText={(next) => {
            setBio(next);
            if (errors.bio) setErrors((p) => ({ ...p, bio: undefined }));
            if (update.isError) update.reset();
          }}
          placeholder="Short bio (max 160 characters)"
          multiline
          maxLength={160}
          editable={!isSaving}
          testID="edit-profile-bio-input"
          error={errors.bio}
        />
        <Text variant="labelStrong">Social links</Text>
        {SOCIAL_FIELDS.map((field) => (
          <Input
            key={field.platform}
            label={field.label}
            value={socialLinks[field.platform]}
            onChangeText={(next) => {
              setSocialLink(field.platform, next);
            }}
            placeholder={field.placeholder}
            autoCapitalize="none"
            keyboardType="url"
            editable={!isSaving}
            testID={`edit-profile-${field.platform}-input`}
            error={errors[field.platform]}
          />
        ))}
        <View style={styles.imageRow}>
          <View style={styles.imageFlex}>
            <Input
              label="Avatar URL"
              value={avatarUrl ?? ""}
              onChangeText={(next) => {
                setAvatarUrl(next.trim().length > 0 ? next : null);
                if (errors.avatarUrl) setErrors((p) => ({ ...p, avatarUrl: undefined }));
              }}
              placeholder="https://…"
              autoCapitalize="none"
              editable={!isSaving}
              testID="edit-profile-avatar-input"
              error={errors.avatarUrl}
            />
          </View>
          <Button
            title={picking === "avatar" ? "…" : "Pick"}
            variant="secondary"
            size="sm"
            testID="edit-profile-avatar-pick-button"
            disabled={isSaving || picking !== null}
            onPress={() => {
              void pickImage("avatar");
            }}
          />
        </View>
        <View style={styles.imageRow}>
          <View style={styles.imageFlex}>
            <Input
              label="Cover URL"
              value={coverUrl ?? ""}
              onChangeText={(next) => {
                setCoverUrl(next.trim().length > 0 ? next : null);
                if (errors.coverUrl) setErrors((p) => ({ ...p, coverUrl: undefined }));
              }}
              placeholder="https://…"
              autoCapitalize="none"
              editable={!isSaving}
              testID="edit-profile-cover-input"
              error={errors.coverUrl}
            />
          </View>
          <Button
            title={picking === "cover" ? "…" : "Pick"}
            variant="secondary"
            size="sm"
            testID="edit-profile-cover-pick-button"
            disabled={isSaving || picking !== null}
            onPress={() => {
              void pickImage("cover");
            }}
          />
        </View>
        {submitError ? (
          <Text variant="caption" color="danger" testID="edit-profile-error">
            {submitError}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  root: {
    gap: 12,
    padding: 16,
  },
  imageRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  imageFlex: {
    flex: 1,
    gap: 4,
  },
});
